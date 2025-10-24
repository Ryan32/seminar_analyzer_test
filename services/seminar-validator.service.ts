// ============================================================================
// SEMINAR VALIDATOR SERVICE
// Version: 2.0.0
// Date: 2025-10-07
// Description: Validates if transcript is a financial advisory seminar
// ============================================================================

import {
    BaseService,
    ValidationError,
    ProcessingError,
    getWordCount,
    calculateDuration,
    sanitizeText
} from './base-service';
import {
    ServiceRequest,
    SeminarValidation,
    ValidationResponse
} from '@/types/microservices';
import { generateText } from 'ai';
import { createAzure } from '@ai-sdk/azure';

// ============================================================================
// TYPES
// ============================================================================

interface ValidationRequest extends ServiceRequest {
    transcript: string;
}

// ============================================================================
// SERVICE IMPLEMENTATION
// ============================================================================

export class SeminarValidatorService extends BaseService<ValidationRequest, ValidationResponse> {
    private azure: ReturnType<typeof createAzure>;
    private model: string;

    constructor() {
        super({
            serviceName: 'SeminarValidator',
            maxRetries: 2,
            timeoutMs: 45000, // 45 seconds
            enableLogging: true
        });

        // Initialize Azure OpenAI
        this.azure = createAzure({
            apiKey: process.env.AZURE_OPENAI_API_KEY || '',
            resourceName: 'aelabs' // Extract from endpoint
        });

        this.model = process.env.AZURE_OPENAI_DEPLOYMENT_NAME || 'gpt-4o';
    }

    // ============================================================================
    // VALIDATION
    // ============================================================================

    protected async validateRequest(request: ValidationRequest): Promise<void> {
        if (!request.job_id) {
            throw new ValidationError('job_id is required');
        }

        if (!request.transcript || typeof request.transcript !== 'string') {
            throw new ValidationError('transcript must be a non-empty string');
        }

        if (request.transcript.length < 100) {
            throw new ValidationError('transcript is too short (minimum 100 characters)');
        }

        // Stub: Skip database job validation
        this.log('debug', `[STUB] Would validate job ${request.job_id} exists in database`);
    }

    // ============================================================================
    // PROCESSING
    // ============================================================================

    protected async process(request: ValidationRequest): Promise<ValidationResponse> {
        const startTime = Date.now();

        // Extract basic metrics
        const wordCount = getWordCount(request.transcript);
        const duration = calculateDuration(request.transcript);

        // Create validation prompt
        const prompt = this.buildValidationPrompt(request.transcript, {
            wordCount,
            duration: duration || undefined
        });

        try {
            // Call Azure OpenAI for validation
            const result = await generateText({
                model: this.azure(this.model),
                prompt,
                temperature: 0.1, // Low temperature for consistent validation
                maxTokens: 1500
            });

            // Parse AI response
            const validation = this.parseValidationResponse(
                result.text,
                request.job_id,
                this.model,
                result.usage?.totalTokens || 0,
                Date.now() - startTime
            );

            return {
                validation,
                should_continue: validation.should_continue_analysis,
                reason: validation.validation_reason
            };

        } catch (error: any) {
            this.log('error', 'AI validation error details', { 
                error: error.message,
                stack: error.stack,
                cause: error.cause
            });
            throw new ProcessingError(
                'Failed to validate seminar',
                'AI_VALIDATION_FAILED',
                { error: error.message, stack: error.stack }
            );
        }
    }

    // ============================================================================
    // SAVE RESULTS
    // ============================================================================

    protected async saveResults(
        jobId: string,
        result: ValidationResponse
    ): Promise<void> {
        // Stub: No database interaction
        this.log('debug', `[STUB] Would save validation results for job ${jobId}`);
    }

    // ============================================================================
    // PRIVATE HELPERS
    // ============================================================================

    private buildValidationPrompt(transcript: string, metadata: {
        wordCount: number;
        duration?: number;
    }): string {
        return `You are an expert at identifying financial advisory seminars. Analyze this transcript and determine if it's a legitimate financial advisory seminar worth scoring.

TRANSCRIPT METADATA:
- Word Count: ${metadata.wordCount}
${metadata.duration ? `- Duration: ${Math.round(metadata.duration / 60)} minutes` : ''}

TRANSCRIPT:
${transcript.substring(0, 5000)} ${transcript.length > 5000 ? '...(truncated)' : ''}

VALIDATION CRITERIA:
1. **Context**: Is this a financial advisory seminar/presentation? (Not a sales pitch, webinar, podcast, or unrelated content)
2. **Audience**: Is it directed at potential clients/prospects? (Not internal training or casual conversation)
3. **Purpose**: Educational presentation about financial topics to attract/educate clients?
4. **Topics**: Financial planning, retirement, investments, taxes, estate planning, insurance?
5. **Structure**: Clear beginning/end, organized presentation, advisor speaking to audience?
6. **Length**: Appropriate duration (typically 30-90 minutes for seminars)?

RESPOND IN THIS EXACT JSON FORMAT:
{
  "is_valid_seminar": true/false,
  "confidence_score": 0.XX (0.00-1.00),
  "detected_context": "description of what this is",
  "detected_audience": "who this is for",
  "detected_purpose": "primary purpose",
  "is_financial_topic": true/false,
  "detected_financial_topics": ["topic1", "topic2"],
  "has_advisor_context": true/false,
  "has_seminar_structure": true/false,
  "appropriate_length": true/false,
  "should_continue_analysis": true/false,
  "validation_reason": "clear explanation of decision",
  "warning_flag": null OR {"level": "warning/error", "message": "issue description"}
}

IMPORTANT:
- Set should_continue_analysis=true ONLY if this is clearly a financial advisory seminar
- Use warning_flag for borderline cases (e.g., "Too short but valid content")
- Be strict but not overly harsh - real seminars should pass validation`;
    }

    private parseValidationResponse(
        aiResponse: string,
        jobId: string,
        model: string,
        tokensUsed: number,
        processingTime: number
    ): SeminarValidation {
        try {
            // Extract JSON from response (handle markdown code blocks)
            const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
            if (!jsonMatch) {
                throw new Error('No JSON found in AI response');
            }

            const parsed = JSON.parse(jsonMatch[0]);

            // Validate required fields
            if (
                typeof parsed.is_valid_seminar !== 'boolean' ||
                typeof parsed.should_continue_analysis !== 'boolean' ||
                !parsed.validation_reason
            ) {
                throw new Error('Invalid validation response structure');
            }

            // Construct validation object
            return {
                id: '', // Will be generated by database
                job_id: jobId,
                is_valid_seminar: parsed.is_valid_seminar,
                confidence_score: parsed.confidence_score || 0,
                detected_context: sanitizeText(parsed.detected_context || ''),
                detected_audience: sanitizeText(parsed.detected_audience || ''),
                detected_purpose: sanitizeText(parsed.detected_purpose || ''),
                is_financial_topic: parsed.is_financial_topic || false,
                detected_financial_topics: Array.isArray(parsed.detected_financial_topics)
                    ? parsed.detected_financial_topics.map((t: string) => sanitizeText(t))
                    : [],
                has_advisor_context: parsed.has_advisor_context || false,
                has_seminar_structure: parsed.has_seminar_structure || false,
                appropriate_length: parsed.appropriate_length || false,
                should_continue_analysis: parsed.should_continue_analysis,
                validation_reason: sanitizeText(parsed.validation_reason),
                warning_flag: parsed.warning_flag || undefined,
                ai_model_used: model,
                tokens_used: tokensUsed,
                processing_time_ms: processingTime,
                created_at: new Date().toISOString()
            };

        } catch (error: any) {
            throw new ProcessingError(
                'Failed to parse validation response',
                'PARSE_ERROR',
                {
                    error: error.message,
                    aiResponse: aiResponse.substring(0, 500)
                }
            );
        }
    }
}

// ============================================================================
// FACTORY FUNCTION
// ============================================================================

export function createSeminarValidator(): SeminarValidatorService {
    return new SeminarValidatorService();
}
