// ============================================================================
// COMPLIANCE CHECK SERVICE
// Version: 2.0.0
// Date: 2025-10-07
// Description: Checks for SEC/FINRA compliance violations
// Points: Up to -50 deduction (0 to -50)
// ============================================================================

import {
    BaseService,
    ValidationError,
    ProcessingError,
    sanitizeText
} from './base-service';
import {
    ServiceRequest,
    ComplianceAnalysis,
    ComplianceIssue
} from '@/types/microservices';
import { generateText } from 'ai';
import { createAzure } from '@ai-sdk/azure';
import { saveComplianceIssues, saveRecommendations } from '@/lib/utils/artifact-db';

// ============================================================================
// TYPES
// ============================================================================

interface ComplianceCheckRequest extends ServiceRequest {
    transcript: string;
}

// ============================================================================
// SERVICE IMPLEMENTATION
// ============================================================================

export class ComplianceCheckerService extends BaseService<ComplianceCheckRequest, ComplianceAnalysis> {
    private azure: ReturnType<typeof createAzure>;
    private model: string;
    private complianceIssues: ComplianceIssue[] = []; // Store issues for artifact persistence

    constructor() {
        super({
            serviceName: 'ComplianceChecker',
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

    protected async validateRequest(request: ComplianceCheckRequest): Promise<void> {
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

    protected async process(request: ComplianceCheckRequest): Promise<ComplianceAnalysis> {
        const startTime = Date.now();

        // Limit transcript to avoid token limits (focus on suspicious content)
        const limitedTranscript = request.transcript.substring(0, 15000);

        const prompt = this.buildAnalysisPrompt(limitedTranscript);

        try {
            const result = await generateText({
                model: this.azure(this.model),
                prompt,
                temperature: 0.2, // Lower temp for compliance - more conservative
            });

            const analysis = this.parseAnalysisResponse(
                result.text,
                request.job_id,
                this.model,
                result.usage?.totalTokens || 0,
                Date.now() - startTime
            );

            // Extract quotes for violations
            if (analysis.red_flag_details && analysis.red_flag_details.length > 0) {
                await this.extractAndSaveQuotes(
                    request.job_id,
                    'compliance',
                    this.extractQuotesFromAnalysis(analysis)
                );
            }

            return analysis;

        } catch (error: any) {
            this.log('error', 'Compliance check failed', {
                error: error.message,
                code: error.code
            });
            throw new ProcessingError(
                'Failed to check compliance',
                'AI_ANALYSIS_FAILED',
                { error: error.message }
            );
        }
    }

    // ============================================================================
    // SAVE RESULTS
    // ============================================================================

    protected async saveResults(jobId: string, result: ComplianceAnalysis): Promise<void> {
        // Stub: No database interaction
        this.log('debug', `[STUB] Would save compliance analysis for job ${jobId}`);
    }

    // ============================================================================
    // PRIVATE HELPERS
    // ============================================================================

    private buildAnalysisPrompt(transcript: string): string {
        return `You are an expert SEC/FINRA compliance analyst reviewing a financial seminar transcript. Identify any compliance violations or red flags.

TRANSCRIPT:
${transcript}

COMPLIANCE RED FLAGS TO CHECK:

CRITICAL VIOLATIONS (High Risk - 20-50 point deduction each):
1. Guaranteed Returns - Promising specific returns or guarantees
2. Performance Promises - Unrealistic performance claims
3. Misleading Statements - Misrepresenting facts or products
4. Unlicensed Claims - Claiming credentials not held
5. Missing Required Disclosures - Not disclosing risks, fees, conflicts

WARNINGS (Medium Risk - 5-15 point deduction each):
1. Inappropriate Comparisons - Misleading product comparisons
2. Pressure Tactics - High-pressure or manipulative language
3. Omission of Risks - Not adequately explaining risks
4. Cherry-picking Data - Selective use of statistics
5. Testimonials without Disclosures - Using testimonials improperly

RESPOND IN THIS EXACT JSON FORMAT:
{
  "compliance_status": "compliant" | "warning" | "violation",
  "risk_level": "low" | "medium" | "high" | "critical",
  "overall_risk_score": 0-100,
  "score_deduction": 0 to -50,
  
  "guaranteed_returns_mentioned": true/false,
  "performance_promises_made": true/false,
  "missing_critical_disclosures": true/false,
  "pressure_tactics_detected": true/false,
  "misleading_statements": true/false,
  "unsuitable_recommendations": true/false,
  "unlicensed_activity_implied": true/false,
  
  "incomplete_risk_warnings": true/false,
  "vague_disclaimers": true/false,
  "oversimplified_concepts": true/false,
  "potential_conflicts_not_disclosed": true/false,
  
  "disclaimers_present": true/false,
  "risk_warnings_adequate": true/false,
  "proper_disclosures": true/false,
  "credentials_stated_accurately": true/false,
  
  "total_red_flags": 0,
  "total_warnings": 0,
  "total_violations": 0,
  
  "red_flag_details": [
    {
      "type": "string",
      "severity": "red_flag",
      "description": "What the issue is",
      "quote": "Exact quote from transcript",
      "recommendation": "How to fix this"
    }
  ],
  
  "warning_details": [
    {
      "type": "string",
      "severity": "warning",
      "description": "What the warning is about",
      "quote": "Exact quote if available",
      "recommendation": "How to address it"
    }
  ],
  
  "recommendations": ["recommendation 1", "recommendation 2", "recommendation 3"],
  "overall_assessment": "2-3 sentence compliance summary"
}

IMPORTANT:
- Be conservative and cautious in identifying violations
- False positives are better than missing real violations
- Focus on SEC Rule 206(4)-1, FINRA 2210, and similar regulations
- Consider if statements could mislead a reasonable investor`;
    }

    private parseAnalysisResponse(
        aiResponse: string,
        jobId: string,
        model: string,
        tokensUsed: number,
        processingTime: number
    ): ComplianceAnalysis {
        try {
            // Remove markdown code blocks if present
            let jsonText = aiResponse.replace(/```json\s*/g, '').replace(/```\s*/g, '');

            const jsonMatch = jsonText.match(/\{[\s\S]*\}/);
            if (!jsonMatch) {
                this.log('error', 'No JSON found in compliance response', { aiResponse });
                throw new Error('No JSON found in AI response');
            }

            const parsed = JSON.parse(jsonMatch[0]);

            // Calculate score deduction based on red flags
            const scoreDeduction = Math.max(-50, Math.min(0, parsed.score_deduction || 0));

            // Store compliance issues for artifact persistence
            const allIssues: ComplianceIssue[] = [
                ...(Array.isArray(parsed.red_flag_details) ? parsed.red_flag_details : []),
                ...(Array.isArray(parsed.warning_details) ? parsed.warning_details : [])
            ];
            this.complianceIssues = allIssues;

            return {
                id: '',
                job_id: jobId,
                compliance_status: parsed.compliance_status || 'compliant',
                risk_level: parsed.risk_level || 'low',
                overall_risk_score: Math.max(0, Math.min(100, parsed.overall_risk_score || 0)),
                guaranteed_returns_mentioned: parsed.guaranteed_returns_mentioned || false,
                performance_promises_made: parsed.performance_promises_made || false,
                missing_critical_disclosures: parsed.missing_critical_disclosures || false,
                pressure_tactics_detected: parsed.pressure_tactics_detected || false,
                misleading_statements: parsed.misleading_statements || false,
                unsuitable_recommendations: parsed.unsuitable_recommendations || false,
                unlicensed_activity_implied: parsed.unlicensed_activity_implied || false,
                incomplete_risk_warnings: parsed.incomplete_risk_warnings || false,
                vague_disclaimers: parsed.vague_disclaimers || false,
                oversimplified_concepts: parsed.oversimplified_concepts || false,
                potential_conflicts_not_disclosed: parsed.potential_conflicts_not_disclosed || false,
                disclaimers_present: parsed.disclaimers_present || false,
                risk_warnings_adequate: parsed.risk_warnings_adequate || false,
                proper_disclosures: parsed.proper_disclosures || false,
                credentials_stated_accurately: parsed.credentials_stated_accurately || false,
                total_red_flags: parsed.total_red_flags || 0,
                total_warnings: parsed.total_warnings || 0,
                total_violations: parsed.total_violations || 0,
                score_deduction: scoreDeduction,
                red_flag_details: Array.isArray(parsed.red_flag_details) ? parsed.red_flag_details : [],
                warning_details: Array.isArray(parsed.warning_details) ? parsed.warning_details : [],
                recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations.slice(0, 6) : [],
                overall_assessment: sanitizeText(parsed.overall_assessment || 'Compliance check completed'),
                ai_model_used: model,
                tokens_used: tokensUsed,
                processing_time_ms: processingTime,
                created_at: new Date().toISOString()
            };

        } catch (error: any) {
            this.log('error', 'Failed to parse compliance analysis', {
                error: error.message,
                aiResponse: aiResponse.substring(0, 1000)
            });
            throw new ProcessingError(
                'Failed to parse compliance analysis',
                'PARSE_ERROR',
                { error: error.message }
            );
        }
    }

    private extractQuotesFromAnalysis(analysis: ComplianceAnalysis): Array<{
        text: string;
        reason: string;
        sentiment: 'positive' | 'neutral' | 'negative';
        score_impact?: number;
        is_top_weakness?: boolean;
    }> {
        const quotes: any[] = [];

        // Add critical red flags
        if (analysis.red_flag_details) {
            analysis.red_flag_details
                .slice(0, 3)
                .forEach((issue: ComplianceIssue, idx: number) => {
                    quotes.push({
                        text: issue.quote || issue.description,
                        reason: `Compliance red flag: ${issue.type}`,
                        sentiment: 'negative',
                        score_impact: -15,
                        is_top_weakness: idx === 0
                    });
                });
        }

        return quotes;
    }
}

// ============================================================================
// FACTORY FUNCTION
// ============================================================================

export function createComplianceChecker(): ComplianceCheckerService {
    return new ComplianceCheckerService();
}
