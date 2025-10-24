// ============================================================================
// TOPIC COVERAGE ANALYSIS SERVICE
// Version: 2.0.0
// Date: 2025-10-07
// Description: Analyzes coverage of key financial topics
// Points: ±20 adjustment based on topic depth
// ============================================================================

import {
    BaseService,
    ValidationError,
    ProcessingError,
    sanitizeText
} from './base-service';
import {
    ServiceRequest,
    TopicCoverageAnalysis,
    TopicDetail
} from '@/types/microservices';
import { generateText } from 'ai';
import { createAzure } from '@ai-sdk/azure';
import { saveTopicDetails, saveRecommendations } from '@/lib/utils/artifact-db';

// ============================================================================
// TYPES
// ============================================================================

interface TopicCoverageRequest extends ServiceRequest {
    transcript: string;
}

// ============================================================================
// SERVICE IMPLEMENTATION
// ============================================================================

export class TopicCoverageService extends BaseService<TopicCoverageRequest, TopicCoverageAnalysis> {
    private azure: ReturnType<typeof createAzure>;
    private model: string;
    private topicDetails: TopicDetail[] = []; // Store topic details for artifact persistence

    constructor() {
        super({
            serviceName: 'TopicCoverage',
            maxRetries: 2,
            timeoutMs: 60000, // 60 seconds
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

    protected async validateRequest(request: TopicCoverageRequest): Promise<void> {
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

    protected async process(request: TopicCoverageRequest): Promise<TopicCoverageAnalysis> {
        const startTime = Date.now();

        // Limit transcript for analysis
        const limitedTranscript = request.transcript.substring(0, 15000);

        const prompt = this.buildAnalysisPrompt(limitedTranscript);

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

            return analysis;

        } catch (error: any) {
            this.log('error', 'Topic coverage analysis failed', {
                error: error.message,
                code: error.code
            });
            throw new ProcessingError(
                'Failed to analyze topic coverage',
                'AI_ANALYSIS_FAILED',
                { error: error.message }
            );
        }
    }

    // ============================================================================
    // SAVE RESULTS
    // ============================================================================

    protected async saveResults(jobId: string, result: TopicCoverageAnalysis): Promise<void> {
        // Stub: No database interaction
        this.log('debug', `[STUB] Would save topic coverage analysis for job ${jobId}`);
    }

    // ============================================================================
    // PRIVATE HELPERS
    // ============================================================================

    private buildAnalysisPrompt(transcript: string): string {
        return `You are an expert at analyzing financial seminar content. Evaluate which key financial topics are covered and how deeply.

TRANSCRIPT:
${transcript}

KEY FINANCIAL TOPICS TO EVALUATE:

1. RETIREMENT PLANNING
   - Retirement income needs
   - Retirement account types (401k, IRA, Roth, etc.)
   - Retirement age considerations
   - Withdrawal strategies

2. TAX STRATEGIES
   - Tax-efficient investing
   - Tax deductions and credits
   - Tax diversification
   - Tax planning for retirement

3. ESTATE PLANNING
   - Wills and trusts
   - Beneficiary designations
   - Estate taxes
   - Legacy planning

4. INVESTMENT STRATEGIES
   - Asset allocation
   - Diversification
   - Risk management
   - Investment selection

5. INSURANCE PLANNING
   - Life insurance
   - Long-term care insurance
   - Disability insurance
   - Annuities

6. SOCIAL SECURITY
   - Claiming strategies
   - Benefit calculations
   - Spousal benefits
   - Timing decisions

7. HEALTHCARE/MEDICARE
   - Medicare parts and enrollment
   - Healthcare costs in retirement
   - Medicare supplement plans
   - Health savings accounts

8. INCOME PLANNING
   - Income distribution strategies
   - Required minimum distributions (RMDs)
   - Multiple income sources
   - Sustainable withdrawal rates

RESPOND IN THIS EXACT JSON FORMAT:
{
  "retirement_planning_covered": true/false,
  "retirement_planning_depth": 0-10,
  "tax_strategies_covered": true/false,
  "tax_strategies_depth": 0-10,
  "estate_planning_covered": true/false,
  "estate_planning_depth": 0-10,
  "investment_strategies_covered": true/false,
  "investment_strategies_depth": 0-10,
  "insurance_planning_covered": true/false,
  "insurance_planning_depth": 0-10,
  "social_security_covered": true/false,
  "social_security_depth": 0-10,
  "healthcare_medicare_covered": true/false,
  "healthcare_medicare_depth": 0-10,
  "income_planning_covered": true/false,
  "income_planning_depth": 0-10,
  
  "total_topics_covered": 0-8,
  "average_topic_depth": 0-10,
  "topic_balance_score": 0-100,
  "comprehensive_coverage": true/false,
  "score_adjustment": -20 to +20,
  
  "topics_well_covered": ["topic name"],
  "topics_mentioned_only": ["topic name"],
  "topics_missing": ["topic name"],
  
  "strengths": ["strength 1", "strength 2", "strength 3"],
  "weaknesses": ["weakness 1", "weakness 2"],
  "recommendations": ["recommendation 1", "recommendation 2", "recommendation 3"],
  "overall_assessment": "2-3 sentence summary"
}

SCORING GUIDANCE:
- Depth 0: Not mentioned
- Depth 1-3: Briefly mentioned only
- Depth 4-6: Adequately covered
- Depth 7-9: Well covered with examples
- Depth 10: Comprehensive coverage

SCORE ADJUSTMENT:
- +20: Covers 7-8 topics with average depth 7+
- +10: Covers 5-6 topics with average depth 6+
- 0: Covers 3-4 topics adequately
- -10: Covers only 1-2 topics
- -20: No substantive financial topics covered`;
    }

    private parseAnalysisResponse(
        aiResponse: string,
        jobId: string,
        model: string,
        tokensUsed: number,
        processingTime: number
    ): TopicCoverageAnalysis {
        try {
            // Remove markdown code blocks if present
            let jsonText = aiResponse.replace(/```json\s*/g, '').replace(/```\s*/g, '');

            const jsonMatch = jsonText.match(/\{[\s\S]*\}/);
            if (!jsonMatch) {
                this.log('error', 'No JSON found in topic coverage response', { aiResponse });
                throw new Error('No JSON found in AI response');
            }

            // Sanitize JSON: remove unary plus before numbers (e.g., "+10" -> "10")
            let cleanedJson = jsonMatch[0].replace(/:\s*\+(\d+)/g, ': $1');

            const parsed = JSON.parse(cleanedJson);

            // Calculate totals
            const topicsCovered = [
                parsed.retirement_planning_covered,
                parsed.tax_strategies_covered,
                parsed.estate_planning_covered,
                parsed.investment_strategies_covered,
                parsed.income_planning_covered,
                parsed.healthcare_ltc_covered,
                parsed.social_security_covered,
                parsed.insurance_strategies_covered
            ].filter(Boolean).length;

            const depths = [
                parsed.retirement_planning_depth || 0,
                parsed.tax_strategies_depth || 0,
                parsed.estate_planning_depth || 0,
                parsed.investment_strategies_depth || 0,
                parsed.income_planning_depth || 0,
                parsed.healthcare_ltc_depth || 0,
                parsed.social_security_depth || 0,
                parsed.insurance_strategies_depth || 0
            ];

            const avgDepth = topicsCovered > 0
                ? depths.reduce((a, b) => a + b, 0) / topicsCovered
                : 0;

            const coveragePercentage = (topicsCovered / 8) * 100;
            const scoreAdjustment = Math.max(-20, Math.min(20, parsed.score_adjustment || 0));

            // Build topic details array for artifact persistence
            const topicDetailsArray: TopicDetail[] = [
                { topic: 'Retirement Planning', covered: parsed.retirement_planning_covered || false, depth: parsed.retirement_planning_depth || 0, key_points: [], quality: '' },
                { topic: 'Tax Strategies', covered: parsed.tax_strategies_covered || false, depth: parsed.tax_strategies_depth || 0, key_points: [], quality: '' },
                { topic: 'Estate Planning', covered: parsed.estate_planning_covered || false, depth: parsed.estate_planning_depth || 0, key_points: [], quality: '' },
                { topic: 'Investment Strategies', covered: parsed.investment_strategies_covered || false, depth: parsed.investment_strategies_depth || 0, key_points: [], quality: '' },
                { topic: 'Income Planning', covered: parsed.income_planning_covered || false, depth: parsed.income_planning_depth || 0, key_points: [], quality: '' },
                { topic: 'Healthcare/LTC', covered: parsed.healthcare_ltc_covered || false, depth: parsed.healthcare_ltc_depth || 0, key_points: [], quality: '' },
                { topic: 'Social Security', covered: parsed.social_security_covered || false, depth: parsed.social_security_depth || 0, key_points: [], quality: '' },
                { topic: 'Insurance Strategies', covered: parsed.insurance_strategies_covered || false, depth: parsed.insurance_strategies_depth || 0, key_points: [], quality: '' }
            ].map(t => ({
                ...t,
                quality: t.depth >= 8 ? 'excellent' : t.depth >= 6 ? 'good' : t.depth >= 4 ? 'fair' : 'poor'
            }));

            // Store for artifact persistence
            this.topicDetails = topicDetailsArray;

            return {
                id: '',
                job_id: jobId,
                retirement_planning_covered: parsed.retirement_planning_covered || false,
                retirement_planning_depth: Math.max(0, Math.min(10, parsed.retirement_planning_depth || 0)),
                tax_strategies_covered: parsed.tax_strategies_covered || false,
                tax_strategies_depth: Math.max(0, Math.min(10, parsed.tax_strategies_depth || 0)),
                estate_planning_covered: parsed.estate_planning_covered || false,
                estate_planning_depth: Math.max(0, Math.min(10, parsed.estate_planning_depth || 0)),
                investment_strategies_covered: parsed.investment_strategies_covered || false,
                investment_strategies_depth: Math.max(0, Math.min(10, parsed.investment_strategies_depth || 0)),
                income_planning_covered: parsed.income_planning_covered || false,
                income_planning_depth: Math.max(0, Math.min(10, parsed.income_planning_depth || 0)),
                healthcare_ltc_covered: parsed.healthcare_ltc_covered || false,
                healthcare_ltc_depth: Math.max(0, Math.min(10, parsed.healthcare_ltc_depth || 0)),
                social_security_covered: parsed.social_security_covered || false,
                social_security_depth: Math.max(0, Math.min(10, parsed.social_security_depth || 0)),
                insurance_strategies_covered: parsed.insurance_strategies_covered || false,
                insurance_strategies_depth: Math.max(0, Math.min(10, parsed.insurance_strategies_depth || 0)),
                topics_covered: topicsCovered,
                topics_expected: 8,
                coverage_percentage: Math.round(coveragePercentage),
                average_depth: Math.round(avgDepth * 10) / 10,
                topic_details: topicDetailsArray,
                score_adjustment: scoreAdjustment,
                coverage_quality: this.calculateCoverageQuality(topicsCovered, avgDepth),
                breadth_vs_depth: this.assessBreadthVsDepth(topicsCovered, avgDepth),
                strengths: Array.isArray(parsed.strengths) ? parsed.strengths.slice(0, 4) : [],
                weaknesses: Array.isArray(parsed.weaknesses) ? parsed.weaknesses.slice(0, 3) : [],
                recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations.slice(0, 4) : [],
                overall_assessment: sanitizeText(parsed.overall_assessment || 'Topic coverage analysis completed'),
                ai_model_used: model,
                tokens_used: tokensUsed,
                processing_time_ms: processingTime,
                created_at: new Date().toISOString()
            };

        } catch (error: any) {
            this.log('error', 'Failed to parse topic coverage analysis', {
                error: error.message,
                aiResponse: aiResponse.substring(0, 1000)
            });
            throw new ProcessingError(
                'Failed to parse topic coverage analysis',
                'PARSE_ERROR',
                { error: error.message }
            );
        }
    }

    private calculateCoverageQuality(topicsCovered: number, avgDepth: number): 'poor' | 'fair' | 'good' | 'excellent' {
        if (topicsCovered >= 6 && avgDepth >= 7) return 'excellent';
        if (topicsCovered >= 4 && avgDepth >= 6) return 'good';
        if (topicsCovered >= 3 && avgDepth >= 4) return 'fair';
        return 'poor';
    }

    private assessBreadthVsDepth(topicsCovered: number, avgDepth: number): string {
        if (topicsCovered >= 6 && avgDepth >= 7) {
            return 'Excellent balance of breadth and depth';
        }
        if (topicsCovered >= 6 && avgDepth < 5) {
            return 'Wide breadth but lacks depth - covers many topics superficially';
        }
        if (topicsCovered <= 3 && avgDepth >= 7) {
            return 'Deep but narrow - focuses heavily on few topics';
        }
        if (topicsCovered >= 4 && avgDepth >= 6) {
            return 'Good balance of breadth and depth';
        }
        return 'Limited both in breadth and depth';
    }
}

// ============================================================================
// FACTORY FUNCTION
// ============================================================================

export function createTopicCoverage(): TopicCoverageService {
    return new TopicCoverageService();
}
