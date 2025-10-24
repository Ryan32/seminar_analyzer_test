// ============================================================================
// CTA DETECTION SERVICE
// Version: 2.0.0
// Date: 2025-10-07
// Description: Detects and analyzes calls-to-action in seminar
// Points: 30 total (15+10+5)
// ============================================================================

import {
    BaseService,
    ValidationError,
    ProcessingError,
    calculatePercentage,
    sanitizeText
} from './base-service';
import {
    ServiceRequest,
    CTAAnalysis,
    DetectedCTA
} from '@/types/microservices';
import { generateText } from 'ai';
import { createAzure } from '@ai-sdk/azure';
import { saveDetectedCTAs, saveRecommendations } from '@/lib/utils/artifact-db';

// ============================================================================
// TYPES
// ============================================================================

interface CTADetectionRequest extends ServiceRequest {
    transcript: string;
}

// ============================================================================
// SERVICE IMPLEMENTATION
// ============================================================================

export class CTADetectorService extends BaseService<CTADetectionRequest, CTAAnalysis> {
    private azure: ReturnType<typeof createAzure>;
    private model: string;
    private detectedCTAs: DetectedCTA[] = []; // Store CTAs for artifact persistence

    constructor() {
        super({
            serviceName: 'CTADetector',
            maxRetries: 2,
            timeoutMs: 60000,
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

    protected async validateRequest(request: CTADetectionRequest): Promise<void> {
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

    protected async process(request: CTADetectionRequest): Promise<CTAAnalysis> {
        const startTime = Date.now();

        // Step 1: Rule-based CTA detection
        const ruleCTAs = this.detectCTAsRuleBased(request.transcript);

        // Step 2: AI validation and enhancement
        const prompt = this.buildDetectionPrompt(request.transcript, ruleCTAs);

        try {
            const result = await generateText({
                model: this.azure(this.model),
                prompt,
                temperature: 0.2,
            });

            const analysis = this.parseDetectionResponse(
                result.text,
                request.job_id,
                ruleCTAs.length,
                this.model,
                result.usage?.totalTokens || 0,
                Date.now() - startTime
            );

            return analysis;

        } catch (error: any) {
            throw new ProcessingError(
                'Failed to detect CTAs',
                'AI_DETECTION_FAILED',
                { error: error.message }
            );
        }
    }

    // ============================================================================
    // SAVE RESULTS
    // ============================================================================

    protected async saveResults(jobId: string, result: CTAAnalysis): Promise<void> {
        // Stub: No database interaction
        this.log('debug', `[STUB] Would save CTA analysis for job ${jobId}`);
    }

    // ============================================================================
    // PRIVATE HELPERS
    // ============================================================================

    private detectCTAsRuleBased(transcript: string): string[] {
        // More precise CTA patterns - must include action verbs
        const ctaPatterns = [
            // Appointment CTAs
            /(?:please|let's|let me|you can|I invite you to|feel free to)\s+(?:schedule|set up|book|arrange).*(?:appointment|consultation|meeting|call|time)/gi,
            /(?:schedule|set up|book|arrange)\s+(?:a|an|your)\s+(?:complimentary|free|no-obligation)?\s*(?:appointment|consultation|meeting|call)/gi,
            
            // Contact CTAs
            /(?:please|you can)\s+(?:call|contact|reach out|email|text)/gi,
            /(?:call|contact|reach out to|email)\s+(?:me|us|my office|our office).*(?:today|now|at)/gi,
            /(?:give us a call|reach out to us|contact us today)/gi,
            
            // Action Item CTAs
            /(?:please|you can|I encourage you to)\s+(?:fill out|complete|submit).*(?:form|card|questionnaire|survey)/gi,
            /(?:visit|check out|go to)\s+(?:our|my)\s+(?:website|site)/gi,
            /(?:scan the|see the).*(?:QR code|card)/gi,
            
            // Referral CTAs
            /(?:bring|invite)\s+(?:a|your)\s+(?:friend|spouse|family member)/gi,
            /(?:refer|recommend).*(?:friends|family|colleagues)/gi,
            
            // Registration CTAs
            /(?:sign up|register|RSVP).*(?:today|now|before)/gi,
            /(?:limited|only)\s+\d+\s+(?:spots|seats|spaces)\s+(?:available|remaining|left)/gi,
        ];

        const detected: string[] = [];
        const sentences = transcript.split(/[.!?]+/);

        for (const sentence of sentences) {
            const trimmed = sentence.trim();
            // Skip very short sentences or those that are just explanations
            if (trimmed.length < 20 || /^(basically|so|and|but|because|however)/i.test(trimmed)) {
                continue;
            }
            
            for (const pattern of ctaPatterns) {
                if (pattern.test(trimmed)) {
                    detected.push(trimmed);
                    break;
                }
            }
        }

        return detected;
    }

    private buildDetectionPrompt(transcript: string, ruleCTAs: string[]): string {
        return `Analyze this financial seminar transcript and identify ONLY TRUE calls-to-action (CTAs).

WHAT IS A CTA?
A Call-to-Action is a specific request for the audience to take an action. It MUST include:
1. An action verb (schedule, call, visit, fill out, contact, register, etc.)
2. A clear request directed at the audience
3. Instructions on how to complete the action

NOT A CTA:
- Educational statements or explanations (e.g., "you're paying the tax now")
- General advice (e.g., "you should consider...")
- Hypothetical scenarios (e.g., "if you were to...")
- Product features or benefits (e.g., "this grows tax-free")

TRUE CTA EXAMPLES:
✓ "Call our office at 555-1234 to schedule your consultation"
✓ "Fill out the card on your table with your contact information"
✓ "Visit our website at example.com to learn more"
✓ "Please see me after the seminar if you'd like to set up a meeting"

TRANSCRIPT:
${transcript.substring(0, 8000)}${transcript.length > 8000 ? '...(truncated)' : ''}

RULE-BASED DETECTIONS (${ruleCTAs.length} found):
${ruleCTAs.slice(0, 10).map((cta, i) => `${i + 1}. ${cta}`).join('\n')}

CTA CATEGORIES:
1. APPOINTMENT - Schedule consultation, meeting, review, one-on-one discussion
2. CONTACT - Call, email, text, reach out to advisor
3. ACTION_ITEM - Fill out form/card, visit website, scan QR code, take materials
4. REFERRAL - Bring friend/family, refer someone to advisor
5. SURVEY_FEEDBACK - Complete evaluation, provide feedback

IMPORTANT GUIDELINES:
- Mark is_relevant=false for explanatory statements, even if they contain action words
- Only mark is_relevant=true if there's a CLEAR REQUEST for audience to take action
- Educational content is NOT a CTA, even with words like "call" or "visit"
- Be strict: when in doubt, mark as is_relevant=false

ANALYZE EACH POTENTIAL CTA FOR:
- Is this actually requesting action from the audience? (is_relevant: true/false)
- Specificity: How clear/specific is the action? (1-10)
- Urgency: Is there urgency/scarcity? (1-10)
- Clarity: How easy to understand and act on? (1-10)
- Placement: Opening/Middle/Closing

SCORING (30 points total):
1. CTA Placement Score (0-10): Are CTAs well-placed throughout?
2. CTA Clarity Score (0-10): How clear and specific are the CTAs?
3. CTA Relevance Score (0-10): Are CTAs relevant to financial advisory?

RESPOND IN THIS EXACT JSON FORMAT:
{
  "detected_ctas": [
    {
      "text": "exact quote",
      "category": "appointment|contact|action_item|referral|survey_feedback",
      "is_relevant": true/false,
      "specificity": 1-10,
      "urgency": 1-10,
      "clarity": 1-10,
      "placement": "opening|middle|closing"
    }
  ],
  
  "has_primary_cta": true/false,
  "primary_cta_clear": true/false,
  
  "cta_placement_score": 0-10,
  "cta_clarity_score": 0-10,
  "cta_relevance_score": 0-10,
  
  "strengths": ["strength 1", "strength 2"],
  "weaknesses": ["weakness 1", "weakness 2"],
  "recommendations": ["recommendation 1", "recommendation 2"],
  "overall_assessment": "2-3 sentences"
}`;
    }

    private parseDetectionResponse(
        aiResponse: string,
        jobId: string,
        ruleBasedCount: number,
        model: string,
        tokensUsed: number,
        processingTime: number
    ): CTAAnalysis {
        try {
            const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
            if (!jsonMatch) {
                throw new Error('No JSON found in AI response');
            }

            const parsed = JSON.parse(jsonMatch[0]);
            const ctas = parsed.detected_ctas || [];

            // Categorize CTAs
            const relevant = ctas.filter((c: any) => c.is_relevant);
            const irrelevant = ctas.filter((c: any) => !c.is_relevant);

            // Convert to DetectedCTA format and store for artifact persistence
            this.detectedCTAs = relevant.map((c: any) => ({
                text: c.text,
                category: c.category,
                position: {
                    start: 0, // Would need transcript parsing for exact positions
                    end: 0,
                    section: c.placement || 'middle'
                },
                quality_scores: {
                    specificity: c.specificity || 0,
                    urgency: c.urgency || 0,
                    clarity: c.clarity || 0
                },
                is_relevant: true
            }));

            const byCat = {
                appointment: relevant.filter((c: any) => c.category === 'appointment').length,
                contact: relevant.filter((c: any) => c.category === 'contact').length,
                action_item: relevant.filter((c: any) => c.category === 'action_item').length,
                referral: relevant.filter((c: any) => c.category === 'referral').length,
                survey_feedback: relevant.filter((c: any) => c.category === 'survey_feedback').length,
            };

            const byPlace = {
                opening: relevant.filter((c: any) => c.placement === 'opening').length,
                middle: relevant.filter((c: any) => c.placement === 'middle').length,
                closing: relevant.filter((c: any) => c.placement === 'closing').length,
            };

            // Calculate averages
            const avgSpec = relevant.length > 0
                ? relevant.reduce((sum: number, c: any) => sum + (c.specificity || 0), 0) / relevant.length
                : 0;
            const avgUrg = relevant.length > 0
                ? relevant.reduce((sum: number, c: any) => sum + (c.urgency || 0), 0) / relevant.length
                : 0;
            const avgClar = relevant.length > 0
                ? relevant.reduce((sum: number, c: any) => sum + (c.clarity || 0), 0) / relevant.length
                : 0;

            const totalScore =
                (parsed.cta_placement_score || 0) +
                (parsed.cta_clarity_score || 0) +
                (parsed.cta_relevance_score || 0);

            const maxScore = 30;
            const percentage = calculatePercentage(totalScore, maxScore);

            return {
                id: '',
                job_id: jobId,
                total_relevant_ctas: relevant.length,
                total_irrelevant_ctas: irrelevant.length,
                cta_density: relevant.length / (Math.max(1, Math.floor(ruleBasedCount / 100))),
                appointment_ctas: byCat.appointment,
                contact_ctas: byCat.contact,
                action_item_ctas: byCat.action_item,
                referral_ctas: byCat.referral,
                survey_feedback_ctas: byCat.survey_feedback,
                has_primary_cta: parsed.has_primary_cta,
                primary_cta_clear: parsed.primary_cta_clear,
                average_specificity_score: Math.round(avgSpec * 10) / 10,
                average_urgency_score: Math.round(avgUrg * 10) / 10,
                average_clarity_score: Math.round(avgClar * 10) / 10,
                opening_ctas: byPlace.opening,
                middle_ctas: byPlace.middle,
                closing_ctas: byPlace.closing,
                detected_ctas: this.detectedCTAs,
                cta_placement_score: parsed.cta_placement_score || 0,
                cta_clarity_score: parsed.cta_clarity_score || 0,
                cta_relevance_score: parsed.cta_relevance_score || 0,
                total_score: totalScore,
                max_possible_score: maxScore,
                percentage_score: percentage,
                strengths: parsed.strengths || [],
                weaknesses: parsed.weaknesses || [],
                recommendations: parsed.recommendations || [],
                overall_assessment: sanitizeText(parsed.overall_assessment || ''),
                ai_model_used: model,
                ai_tokens_used: tokensUsed,
                processing_time_ms: processingTime,
                created_at: new Date().toISOString()
            };

        } catch (error: any) {
            throw new ProcessingError(
                'Failed to parse CTA detection',
                'PARSE_ERROR',
                { error: error.message }
            );
        }
    }
}

// ============================================================================
// FACTORY FUNCTION
// ============================================================================

export function createCTADetector(): CTADetectorService {
    return new CTADetectorService();
}
