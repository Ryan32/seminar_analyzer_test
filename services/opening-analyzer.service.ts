// ============================================================================
// OPENING ANALYSIS SERVICE
// Version: 2.0.0
// Date: 2025-10-07
// Description: Analyzes seminar opening (hook, intro, credibility, purpose)
// Points: 70 total (15+10+15+15+15)
// ============================================================================

import {
    BaseService,
    ValidationError,
    ProcessingError,
    getWordCount,
    calculatePercentage,
    sanitizeText
} from './base-service';
import {
    ServiceRequest,
    OpeningAnalysis
} from '@/types/microservices';
import { generateText } from 'ai';
import { createAzure } from '@ai-sdk/azure';

// ============================================================================
// TYPES
// ============================================================================

interface OpeningAnalysisRequest extends ServiceRequest {
    transcript: string;
}

// ============================================================================
// SERVICE IMPLEMENTATION
// ============================================================================

export class OpeningAnalyzerService extends BaseService<OpeningAnalysisRequest, OpeningAnalysis> {
    private azure: ReturnType<typeof createAzure>;
    private model: string;

    constructor() {
        super({
            serviceName: 'OpeningAnalyzer',
            maxRetries: 2,
            timeoutMs: 60000, // 60 seconds
            enableLogging: true
        });

        // Initialize Azure OpenAI
        this.azure = createAzure({
            apiKey: process.env.AZURE_OPENAI_API_KEY || '',
            resourceName: 'aelabs'
        });

        this.model = process.env.AZURE_OPENAI_DEPLOYMENT_NAME || 'gpt-4o';
    }

    // ============================================================================
    // VALIDATION
    // ============================================================================

    protected async validateRequest(request: OpeningAnalysisRequest): Promise<void> {
        if (!request.job_id) {
            throw new ValidationError('job_id is required');
        }

        if (!request.transcript || typeof request.transcript !== 'string') {
            throw new ValidationError('transcript must be a non-empty string');
        }

        // Stub: Skip database validation
        this.log('debug', `[STUB] Would validate job ${request.job_id} in database`);
    }

    // ============================================================================
    // PROCESSING
    // ============================================================================

    protected async process(request: OpeningAnalysisRequest): Promise<OpeningAnalysis> {
        const startTime = Date.now();

        // Extract opening section (first ~15% or up to 2000 words)
        const opening = this.extractOpeningSection(request.transcript);

        // Create analysis prompt
        const prompt = this.buildAnalysisPrompt(opening);

        try {
            // Call Azure OpenAI
            const result = await generateText({
                model: this.azure(this.model),
                prompt,
                temperature: 0.3, // Balanced for analysis
            });

            // Parse AI response
            const analysis = this.parseAnalysisResponse(
                result.text,
                request.job_id,
                opening,
                this.model,
                result.usage?.totalTokens || 0,
                Date.now() - startTime
            );

            // Extract quotes for evidence
            await this.extractAndSaveQuotes(
                request.job_id,
                'opening',
                this.extractQuotesFromAnalysis(analysis, opening)
            );

            return analysis;

        } catch (error: any) {
            this.log('error', 'Opening analysis failed', {
                error: error.message,
                code: error.code,
                details: error.details,
                stack: error.stack
            });
            throw new ProcessingError(
                'Failed to analyze opening',
                'AI_ANALYSIS_FAILED',
                {
                    error: error.message,
                    code: error.code,
                    details: error.details
                }
            );
        }
    }

    // ============================================================================
    // SAVE RESULTS
    // ============================================================================

    protected async saveResults(
        jobId: string,
        result: OpeningAnalysis
    ): Promise<void> {
        // Stub: No database interaction
        this.log('debug', `[STUB] Would save opening analysis for job ${jobId}`);
    }

    // ============================================================================
    // PRIVATE HELPERS
    // ============================================================================

    private extractOpeningSection(transcript: string): string {
        const words = transcript.split(/\s+/);
        const openingWords = Math.min(2000, Math.floor(words.length * 0.15));
        return words.slice(0, openingWords).join(' ');
    }

    private buildAnalysisPrompt(opening: string): string {
        return `You are an expert at analyzing financial seminar openings. Evaluate this opening section and provide detailed scoring.

OPENING SECTION:
${opening}

SCORING CRITERIA (70 points total):

1. HOOK/ATTENTION GRABBER (0-15 points)
   - Strong opening statement or question
   - Story, statistic, or compelling fact
   - Immediately captures attention
   - Relevant to audience concerns

2. INTRODUCTION (0-10 points)
   - Advisor introduces themselves
   - States credentials/experience
   - Establishes rapport
   - Professional and confident tone

3. CREDIBILITY (0-15 points)
   - Years of experience mentioned
   - Relevant certifications (CFP, etc.)
   - Track record or client results
   - Professional affiliations
   - Local presence/community connection

4. PURPOSE CLARITY (0-15 points)
   - Clearly states seminar purpose
   - Sets expectations for content
   - Outlines agenda/topics
   - Defines what attendees will learn

5. ENGAGEMENT (0-15 points)
   - Addresses audience directly
   - Creates connection/relatability
   - Shows understanding of concerns
   - Interactive or inclusive language
   - Sets positive tone

RESPOND IN THIS EXACT JSON FORMAT:
{
  "hook_score": 0-15,
  "introduction_score": 0-10,
  "credibility_score": 0-15,
  "purpose_clarity_score": 0-15,
  "engagement_score": 0-15,
  
  "has_hook": true/false,
  "has_story": true/false,
  "has_statistics": true/false,
  "has_question": true/false,
  "states_purpose_clearly": true/false,
  "establishes_credibility": true/false,
  "engages_audience": true/false,
  
  "story_count": 0,
  "question_count": 0,
  
  "strengths": ["strength 1", "strength 2", "strength 3"],
  "weaknesses": ["weakness 1", "weakness 2"],
  "recommendations": ["recommendation 1", "recommendation 2", "recommendation 3"],
  "overall_assessment": "2-3 sentence summary",
  
  "supporting_quotes": [
    {
      "quote": "exact quote from opening",
      "category": "hook|introduction|credibility|purpose|engagement",
      "sentiment": "positive|negative",
      "reason": "why this quote matters"
    }
  ]
}

IMPORTANT:
- Be specific in strengths/weaknesses
- Provide actionable recommendations
- Include 5-8 supporting quotes as evidence
- Scores should reflect actual quality, not be inflated`;
    }

    private parseAnalysisResponse(
        aiResponse: string,
        jobId: string,
        opening: string,
        model: string,
        tokensUsed: number,
        processingTime: number
    ): OpeningAnalysis {
        try {
            // Try to extract JSON - handle markdown code blocks
            let jsonText = aiResponse;

            // Remove markdown code blocks if present
            jsonText = jsonText.replace(/```json\s*/g, '').replace(/```\s*/g, '');

            // Find JSON object
            const jsonMatch = jsonText.match(/\{[\s\S]*\}/);
            if (!jsonMatch) {
                this.log('error', 'No JSON found in response', { aiResponse });
                throw new Error('No JSON found in AI response');
            }

            const parsed = JSON.parse(jsonMatch[0]);

            // Validate required fields with defaults
            const hook_score = Math.max(0, Math.min(15, parsed.hook_score || 0));
            const introduction_score = Math.max(0, Math.min(10, parsed.introduction_score || 0));
            const credibility_score = Math.max(0, Math.min(15, parsed.credibility_score || 0));
            const purpose_clarity_score = Math.max(0, Math.min(15, parsed.purpose_clarity_score || 0));
            const engagement_score = Math.max(0, Math.min(15, parsed.engagement_score || 0));

            // Calculate total score
            const totalScore =
                hook_score +
                introduction_score +
                credibility_score +
                purpose_clarity_score +
                engagement_score;

            const maxScore = 70;
            const percentage = calculatePercentage(totalScore, maxScore);

            return {
                id: '',
                job_id: jobId,
                hook_score,
                introduction_score,
                credibility_score,
                purpose_clarity_score,
                engagement_score,
                total_score: totalScore,
                max_possible_score: maxScore,
                percentage_score: percentage,
                has_hook: parsed.has_hook || false,
                has_story: parsed.has_story || false,
                has_statistics: parsed.has_statistics || false,
                has_question: parsed.has_question || false,
                states_purpose_clearly: parsed.states_purpose_clearly || false,
                establishes_credibility: parsed.establishes_credibility || false,
                engages_audience: parsed.engages_audience || false,
                opening_duration_seconds: undefined,
                opening_word_count: getWordCount(opening),
                story_count: parsed.story_count || 0,
                question_count: parsed.question_count || 0,
                strengths: Array.isArray(parsed.strengths) ? parsed.strengths.slice(0, 5) : [],
                weaknesses: Array.isArray(parsed.weaknesses) ? parsed.weaknesses.slice(0, 5) : [],
                recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations.slice(0, 5) : [],
                overall_assessment: sanitizeText(parsed.overall_assessment || 'Analysis completed'),
                ai_model_used: model,
                tokens_used: tokensUsed,
                processing_time_ms: processingTime,
                created_at: new Date().toISOString()
            };

        } catch (error: any) {
            this.log('error', 'Failed to parse opening analysis', {
                error: error.message,
                aiResponse: aiResponse.substring(0, 1000),
                fullResponse: aiResponse
            });
            throw new ProcessingError(
                'Failed to parse opening analysis',
                'PARSE_ERROR',
                {
                    error: error.message,
                    aiResponse: aiResponse.substring(0, 1000),
                    hint: 'Check console logs for full AI response'
                }
            );
        }
    }

    private extractQuotesFromAnalysis(analysis: OpeningAnalysis, opening: string): Array<{
        text: string;
        reason: string;
        sentiment: 'positive' | 'neutral' | 'negative';
        score_impact?: number;
        is_top_strength?: boolean;
        is_top_weakness?: boolean;
    }> {
        const quotes: any[] = [];

        // Add strength quotes
        analysis.strengths.slice(0, 3).forEach((strength, idx) => {
            quotes.push({
                text: strength,
                reason: 'Key strength in opening',
                sentiment: 'positive',
                score_impact: idx === 0 ? 5 : 3,
                is_top_strength: idx === 0
            });
        });

        // Add weakness quotes
        analysis.weaknesses.slice(0, 2).forEach((weakness, idx) => {
            quotes.push({
                text: weakness,
                reason: 'Area for improvement in opening',
                sentiment: 'negative',
                score_impact: idx === 0 ? -3 : -2,
                is_top_weakness: idx === 0
            });
        });

        return quotes;
    }
}

// ============================================================================
// FACTORY FUNCTION
// ============================================================================

export function createOpeningAnalyzer(): OpeningAnalyzerService {
    return new OpeningAnalyzerService();
}
