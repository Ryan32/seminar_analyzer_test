// ============================================================================
// CONTENT ANALYSIS SERVICE
// Version: 2.0.0
// Date: 2025-10-07
// Description: Analyzes main seminar content (educational value, structure, etc.)
// Points: 280 total (70+70+70+70)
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
    ContentAnalysis
} from '@/types/microservices';
import { generateText } from 'ai';
import { createAzure } from '@ai-sdk/azure';
import { saveRecommendations } from '@/lib/utils/artifact-db';

// ============================================================================
// TYPES
// ============================================================================

interface ContentAnalysisRequest extends ServiceRequest {
    transcript: string;
}

// ============================================================================
// SERVICE IMPLEMENTATION
// ============================================================================

export class ContentAnalyzerService extends BaseService<ContentAnalysisRequest, ContentAnalysis> {
    private azure: ReturnType<typeof createAzure>;
    private model: string;

    constructor() {
        super({
            serviceName: 'ContentAnalyzer',
            maxRetries: 2,
            timeoutMs: 90000, // 90 seconds - longest service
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

    protected async validateRequest(request: ContentAnalysisRequest): Promise<void> {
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

    protected async process(request: ContentAnalysisRequest): Promise<ContentAnalysis> {
        const startTime = Date.now();

        // Extract main content section (middle 70% of transcript)
        const content = this.extractContentSection(request.transcript);

        const prompt = this.buildAnalysisPrompt(content);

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
                'content',
                this.extractQuotesFromAnalysis(analysis)
            );

            return analysis;

        } catch (error: any) {
            this.log('error', 'Content analysis failed', {
                error: error.message,
                code: error.code
            });
            throw new ProcessingError(
                'Failed to analyze content',
                'AI_ANALYSIS_FAILED',
                { error: error.message }
            );
        }
    }

    // ============================================================================
    // SAVE RESULTS
    // ============================================================================

    protected async saveResults(jobId: string, result: ContentAnalysis): Promise<void> {
        // Stub: No database interaction
        this.log('debug', `[STUB] Would save content analysis for job ${jobId}`);
    }

    // ============================================================================
    // PRIVATE HELPERS
    // ============================================================================

    private extractContentSection(transcript: string): string {
        const words = transcript.split(/\s+/);
        // Skip first 15% (opening) and last 15% (closing), take middle 70%
        const start = Math.floor(words.length * 0.15);
        const end = Math.floor(words.length * 0.85);
        return words.slice(start, end).join(' ');
    }

    private buildAnalysisPrompt(content: string): string {
        // Limit content to avoid token limits
        const limitedContent = content.substring(0, 12000);

        return `You are an expert at analyzing financial seminar content. Evaluate the MAIN CONTENT section and provide detailed scoring.

MAIN CONTENT SECTION:
${limitedContent}${content.length > 12000 ? '...(truncated)' : ''}

SCORING CRITERIA (280 points total - 70 each):

1. EDUCATIONAL VALUE (0-70 points)
   - Concepts explained clearly and accurately
   - Relevant examples and case studies provided
   - Financial terminology explained appropriately
   - Complexity matches audience level
   - Actionable takeaways and practical tips
   - Depth of information provided

2. STRUCTURE & FLOW (0-70 points)
   - Logical progression of topics
   - Smooth transitions between sections
   - Good time management and pacing
   - Clear organization and sectioning
   - Content stays on track
   - No rambling or tangents

3. VALUE PROPOSITION (0-70 points)
   - Clear differentiation from competitors
   - Benefits of services articulated well
   - Problem-solution framing used
   - Unique process or approach presented
   - Why work with this advisor is clear
   - Value of advice demonstrated

4. ENGAGEMENT (0-70 points)
   - Questions posed to audience
   - Stories and case studies used
   - Interactive elements included
   - Direct audience references ("you", "your")
   - Maintains interest throughout
   - Relatable and conversational

RESPOND IN THIS EXACT JSON FORMAT:
{
  "educational_value_score": 0-70,
  "structure_flow_score": 0-70,
  "value_proposition_score": 0-70,
  "engagement_score": 0-70,
  
  "concepts_explained_clearly": true/false,
  "examples_provided": true/false,
  "terminology_explained": true/false,
  "complexity_appropriate": true/false,
  "actionable_takeaways": true/false,
  
  "logical_progression": true/false,
  "smooth_transitions": true/false,
  "time_management_good": true/false,
  "clear_sections": true/false,
  
  "clear_differentiation": true/false,
  "benefits_articulated": true/false,
  "problem_solution_framing": true/false,
  "unique_process_presented": true/false,
  
  "questions_asked_to_audience": 0,
  "stories_or_case_studies": 0,
  "interactive_elements": 0,
  "audience_references": 0,
  
  "strengths": ["strength 1", "strength 2", "strength 3", "strength 4"],
  "weaknesses": ["weakness 1", "weakness 2", "weakness 3"],
  "recommendations": ["recommendation 1", "recommendation 2", "recommendation 3", "recommendation 4"],
  "overall_assessment": "3-4 sentence summary"
}

IMPORTANT:
- This is the MAIN CONTENT only (not opening/closing)
- Be thorough but realistic in scoring
- Provide specific, actionable feedback`;
    }

    private parseAnalysisResponse(
        aiResponse: string,
        jobId: string,
        model: string,
        tokensUsed: number,
        processingTime: number
    ): ContentAnalysis {
        try {
            // Remove markdown code blocks if present
            let jsonText = aiResponse.replace(/```json\s*/g, '').replace(/```\s*/g, '');

            const jsonMatch = jsonText.match(/\{[\s\S]*\}/);
            if (!jsonMatch) {
                this.log('error', 'No JSON found in content analysis response', { aiResponse });
                throw new Error('No JSON found in AI response');
            }

            const parsed = JSON.parse(jsonMatch[0]);

            // Validate and clamp scores
            const educational_value_score = Math.max(0, Math.min(70, parsed.educational_value_score || 0));
            const structure_flow_score = Math.max(0, Math.min(70, parsed.structure_flow_score || 0));
            const value_proposition_score = Math.max(0, Math.min(70, parsed.value_proposition_score || 0));
            const engagement_score = Math.max(0, Math.min(70, parsed.engagement_score || 0));

            const totalScore =
                educational_value_score +
                structure_flow_score +
                value_proposition_score +
                engagement_score;

            const maxScore = 280;
            const percentage = calculatePercentage(totalScore, maxScore);

            return {
                id: '',
                job_id: jobId,
                educational_value_score,
                structure_flow_score,
                value_proposition_score,
                engagement_score,
                total_score: totalScore,
                max_possible_score: maxScore,
                percentage_score: percentage,
                concepts_explained_clearly: parsed.concepts_explained_clearly || false,
                examples_provided: parsed.examples_provided || false,
                terminology_explained: parsed.terminology_explained || false,
                complexity_appropriate: parsed.complexity_appropriate || false,
                actionable_takeaways: parsed.actionable_takeaways || false,
                logical_progression: parsed.logical_progression || false,
                smooth_transitions: parsed.smooth_transitions || false,
                time_management_good: parsed.time_management_good || false,
                clear_sections: parsed.clear_sections || false,
                clear_differentiation: parsed.clear_differentiation || false,
                benefits_articulated: parsed.benefits_articulated || false,
                problem_solution_framing: parsed.problem_solution_framing || false,
                unique_process_presented: parsed.unique_process_presented || false,
                questions_asked_to_audience: parsed.questions_asked_to_audience || 0,
                stories_or_case_studies: parsed.stories_or_case_studies || 0,
                interactive_elements: parsed.interactive_elements || 0,
                audience_references: parsed.audience_references || 0,
                strengths: Array.isArray(parsed.strengths) ? parsed.strengths.slice(0, 6) : [],
                weaknesses: Array.isArray(parsed.weaknesses) ? parsed.weaknesses.slice(0, 4) : [],
                recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations.slice(0, 6) : [],
                overall_assessment: sanitizeText(parsed.overall_assessment || 'Analysis completed'),
                ai_model_used: model,
                tokens_used: tokensUsed,
                processing_time_ms: processingTime,
                created_at: new Date().toISOString()
            };

        } catch (error: any) {
            this.log('error', 'Failed to parse content analysis', {
                error: error.message,
                aiResponse: aiResponse.substring(0, 1000)
            });
            throw new ProcessingError(
                'Failed to parse content analysis',
                'PARSE_ERROR',
                { error: error.message }
            );
        }
    }

    private extractQuotesFromAnalysis(analysis: ContentAnalysis): Array<{
        text: string;
        reason: string;
        sentiment: 'positive' | 'neutral' | 'negative';
        score_impact?: number;
        is_top_strength?: boolean;
        is_top_weakness?: boolean;
    }> {
        const quotes: any[] = [];

        // Add top strengths
        analysis.strengths.slice(0, 3).forEach((strength, idx) => {
            quotes.push({
                text: strength,
                reason: 'Key strength in content delivery',
                sentiment: 'positive',
                score_impact: idx === 0 ? 10 : 5,
                is_top_strength: idx === 0
            });
        });

        // Add top weaknesses
        analysis.weaknesses.slice(0, 2).forEach((weakness, idx) => {
            quotes.push({
                text: weakness,
                reason: 'Content improvement area',
                sentiment: 'negative',
                score_impact: idx === 0 ? -5 : -3,
                is_top_weakness: idx === 0
            });
        });

        return quotes;
    }
}

// ============================================================================
// FACTORY FUNCTION
// ============================================================================

export function createContentAnalyzer(): ContentAnalyzerService {
    return new ContentAnalyzerService();
}
