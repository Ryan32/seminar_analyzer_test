// ============================================================================
// CLOSING ANALYSIS SERVICE
// Version: 2.0.0
// Date: 2025-10-07
// Description: Analyzes seminar closing (summary, next steps, urgency)
// Points: 70 total (15+15+15+15+10)
// ============================================================================

import {
    BaseService,
    ValidationError,
    ProcessingError,
    calculatePercentage,
    sanitizeText,
    getWordCount
} from './base-service';
import {
    ServiceRequest,
    ClosingAnalysis
} from '@/types/microservices';
import { generateText } from 'ai';
import { createAzure } from '@ai-sdk/azure';
import { saveRecommendations } from '@/lib/utils/artifact-db';

// ============================================================================
// TYPES
// ============================================================================

interface ClosingAnalysisRequest extends ServiceRequest {
    transcript: string;
}

// ============================================================================
// SERVICE IMPLEMENTATION
// ============================================================================

export class ClosingAnalyzerService extends BaseService<ClosingAnalysisRequest, ClosingAnalysis> {
    private azure: ReturnType<typeof createAzure>;
    private model: string;

    constructor() {
        super({
            serviceName: 'ClosingAnalyzer',
            maxRetries: 2,
            timeoutMs: 45000, // 45 seconds
            enableLogging: true
        });

        this.azure = createAzure({
            apiKey: process.env.AZURE_OPENAI_API_KEY || '',
            resourceName: 'aelabs'
        });

        this.model = process.env.AZURE_OPENAI_DEPLOYMENT_NAME || 'gpt-4o';
    }

    // ============================================================================
    // VALIDATION
    // ============================================================================

    protected async validateRequest(request: ClosingAnalysisRequest): Promise<void> {
        if (!request.job_id) {
            throw new ValidationError('job_id is required');
        }

        if (!request.transcript) {
            throw new ValidationError('transcript is required');
        }

        // Stub: Skip database validation
        this.log('debug', `[STUB] Would validate job ${request.job_id} in database`);
    }

    // ============================================================================
    // PROCESSING
    // ============================================================================

    protected async process(request: ClosingAnalysisRequest): Promise<ClosingAnalysis> {
        const startTime = Date.now();

        // Extract closing section (last 15% or min 2000 words)
        const closing = this.extractClosingSection(request.transcript);

        const prompt = this.buildAnalysisPrompt(closing);

        try {
            const result = await generateText({
                model: this.azure(this.model),
                prompt,
                temperature: 0.3,
            });

            const analysis = this.parseAnalysisResponse(
                result.text,
                request.job_id,
                this.model,
                result.usage?.totalTokens || 0,
                Date.now() - startTime
            );

            // Extract quotes for evidence
            await this.extractAndSaveQuotes(
                request.job_id,
                'closing',
                this.extractQuotesFromAnalysis(analysis)
            );

            return analysis;

        } catch (error: any) {
            this.log('error', 'Closing analysis failed', {
                error: error.message,
                code: error.code
            });
            throw new ProcessingError(
                'Failed to analyze closing',
                'AI_ANALYSIS_FAILED',
                { error: error.message }
            );
        }
    }

    // ============================================================================
    // SAVE RESULTS
    // ============================================================================

    protected async saveResults(jobId: string, result: ClosingAnalysis): Promise<void> {
        // Stub: No database interaction
        this.log('debug', `[STUB] Would save closing analysis for job ${jobId}`);
    }

    // ============================================================================
    // PRIVATE HELPERS
    // ============================================================================

    private extractClosingSection(transcript: string): string {
        const words = transcript.split(/\s+/);
        const targetWords = Math.max(2000, Math.floor(words.length * 0.15));
        return words.slice(-targetWords).join(' ');
    }

    private buildAnalysisPrompt(closing: string): string {
        return `You are an expert at analyzing financial seminar closings. Evaluate the CLOSING section and provide detailed scoring.

CLOSING SECTION:
${closing}

SCORING CRITERIA (70 points total):

1. SUMMARY (0-15 points)
   - Recaps key points effectively
   - Reinforces main takeaways
   - Ties content together well
   - Clear and concise summary

2. VALUE REINFORCEMENT (0-15 points)
   - Restates benefits of working together
   - Reinforces advisor's unique value
   - Reminds of problems solved
   - Creates confidence in solution

3. NEXT STEPS (0-15 points)
   - Provides clear action items
   - Makes it easy to follow up
   - Sets expectations properly
   - Removes friction from process

4. CTA EFFECTIVENESS (0-15 points)
   - Strong, clear call-to-action
   - Specific about what to do
   - Makes CTA compelling
   - Addresses potential hesitation

5. URGENCY (0-10 points)
   - Creates appropriate urgency
   - Uses deadlines or scarcity
   - Motivates immediate action
   - Not manipulative or pushy

RESPOND IN THIS EXACT JSON FORMAT:
{
  "summary_score": 0-15,
  "value_reinforcement_score": 0-15,
  "next_steps_score": 0-15,
  "cta_presence_score": 0-15,
  "urgency_score": 0-10,
  
  "has_summary": true/false,
  "summary_recaps_key_points": true/false,
  "reinforces_value_proposition": true/false,
  "provides_clear_next_steps": true/false,
  "includes_strong_cta": true/false,
  "creates_urgency": true/false,
  "creates_scarcity": true/false,
  "professional_wrapup": true/false,
  
  "strengths": ["strength 1", "strength 2", "strength 3"],
  "weaknesses": ["weakness 1", "weakness 2"],
  "recommendations": ["recommendation 1", "recommendation 2", "recommendation 3"],
  "overall_assessment": "2-3 sentence summary"
}

IMPORTANT:
- This is the CLOSING only (last 15% of seminar)
- Strong closings create action and momentum
- Be specific about what works and what doesn't`;
    }

    private parseAnalysisResponse(
        aiResponse: string,
        jobId: string,
        model: string,
        tokensUsed: number,
        processingTime: number
    ): ClosingAnalysis {
        try {
            // Remove markdown code blocks if present
            let jsonText = aiResponse.replace(/```json\s*/g, '').replace(/```\s*/g, '');

            const jsonMatch = jsonText.match(/\{[\s\S]*\}/);
            if (!jsonMatch) {
                this.log('error', 'No JSON found in closing analysis response', { aiResponse });
                throw new Error('No JSON found in AI response');
            }

            const parsed = JSON.parse(jsonMatch[0]);

            // Validate and clamp scores
            const summary_score = Math.max(0, Math.min(15, parsed.summary_score || 0));
            const value_reinforcement_score = Math.max(0, Math.min(15, parsed.value_reinforcement_score || 0));
            const next_steps_score = Math.max(0, Math.min(15, parsed.next_steps_score || 0));
            const cta_presence_score = Math.max(0, Math.min(15, parsed.cta_presence_score || 0));
            const urgency_score = Math.max(0, Math.min(10, parsed.urgency_score || 0));

            const totalScore =
                summary_score +
                value_reinforcement_score +
                next_steps_score +
                cta_presence_score +
                urgency_score;

            const maxScore = 70;
            const percentage = calculatePercentage(totalScore, maxScore);

            return {
                id: '',
                job_id: jobId,
                summary_score,
                value_reinforcement_score,
                next_steps_score,
                cta_presence_score,
                urgency_score,
                total_score: totalScore,
                max_possible_score: maxScore,
                percentage_score: percentage,
                has_summary: parsed.has_summary || false,
                summary_recaps_key_points: parsed.summary_recaps_key_points || false,
                reinforces_value_proposition: parsed.reinforces_value_proposition || false,
                provides_clear_next_steps: parsed.provides_clear_next_steps || false,
                includes_strong_cta: parsed.includes_strong_cta || false,
                creates_urgency: parsed.creates_urgency || false,
                creates_scarcity: parsed.creates_scarcity || false,
                professional_wrapup: parsed.professional_wrapup || false,
                strengths: Array.isArray(parsed.strengths) ? parsed.strengths.slice(0, 4) : [],
                weaknesses: Array.isArray(parsed.weaknesses) ? parsed.weaknesses.slice(0, 3) : [],
                recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations.slice(0, 4) : [],
                overall_assessment: sanitizeText(parsed.overall_assessment || 'Analysis completed'),
                ai_model_used: model,
                tokens_used: tokensUsed,
                processing_time_ms: processingTime,
                created_at: new Date().toISOString()
            };

        } catch (error: any) {
            this.log('error', 'Failed to parse closing analysis', {
                error: error.message,
                aiResponse: aiResponse.substring(0, 1000)
            });
            throw new ProcessingError(
                'Failed to parse closing analysis',
                'PARSE_ERROR',
                { error: error.message }
            );
        }
    }

    private extractQuotesFromAnalysis(analysis: ClosingAnalysis): Array<{
        text: string;
        reason: string;
        sentiment: 'positive' | 'neutral' | 'negative';
        score_impact?: number;
        is_top_strength?: boolean;
        is_top_weakness?: boolean;
    }> {
        const quotes: any[] = [];

        // Add top strengths
        analysis.strengths.slice(0, 2).forEach((strength, idx) => {
            quotes.push({
                text: strength,
                reason: 'Key strength in closing',
                sentiment: 'positive',
                score_impact: idx === 0 ? 5 : 3,
                is_top_strength: idx === 0
            });
        });

        // Add top weakness
        if (analysis.weaknesses.length > 0) {
            quotes.push({
                text: analysis.weaknesses[0],
                reason: 'Closing improvement area',
                sentiment: 'negative',
                score_impact: -3,
                is_top_weakness: true
            });
        }

        return quotes;
    }
}

// ============================================================================
// FACTORY FUNCTION
// ============================================================================

export function createClosingAnalyzer(): ClosingAnalyzerService {
    return new ClosingAnalyzerService();
}
