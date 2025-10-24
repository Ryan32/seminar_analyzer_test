// ============================================================================
// TEST ANALYSIS API ENDPOINT
// Purpose: Simple endpoint to test individual analysis services
// Usage: POST to /api/test-analysis with { serviceName, transcript, jobId }
// STUB MODE: Database operations disabled for testing
// ============================================================================

import { NextRequest, NextResponse } from 'next/server';
import { SpeechAnalyzerService } from '@/services/speech-analyzer.service';
import { OpeningAnalyzerService } from '@/services/opening-analyzer.service';
import { ContentAnalyzerService } from '@/services/content-analyzer.service';
import { ClosingAnalyzerService } from '@/services/closing-analyzer.service';
import { CTADetectorService } from '@/services/cta-detector.service';
import { ComplianceCheckerService } from '@/services/compliance-checker.service';
import { TopicCoverageService } from '@/services/topic-coverage.service';
import { SeminarValidatorService } from '@/services/seminar-validator.service';

export async function POST(request: NextRequest) {
    try {
        const body = await request.json();
        const { serviceName, transcript: rawTranscript, jobId } = body;

        // Validation
        if (!serviceName || !rawTranscript) {
            return NextResponse.json({
                success: false,
                error: { 
                    code: 'INVALID_REQUEST',
                    message: 'serviceName and transcript are required' 
                }
            }, { status: 400 });
        }

        // Extract transcript text from AWS Transcribe format
        let transcript: string;
        if (typeof rawTranscript === 'string') {
            transcript = rawTranscript;
        } else if (rawTranscript.results?.transcripts?.[0]?.transcript) {
            transcript = rawTranscript.results.transcripts[0].transcript;
        } else if (rawTranscript.transcript) {
            transcript = rawTranscript.transcript;
        } else {
            return NextResponse.json({
                success: false,
                error: { 
                    code: 'INVALID_TRANSCRIPT_FORMAT',
                    message: 'Could not extract transcript text from provided format' 
                }
            }, { status: 400 });
        }

        const testJobId = jobId || `test-${Date.now()}`;

        // Stub: Skip database job creation
        console.log(`[STUB] Would create test job: ${testJobId}`);

        // Execute requested service
        let result;
        const startTime = Date.now();

        switch (serviceName) {
            case 'validator':
                const validatorService = new SeminarValidatorService();
                result = await validatorService.execute({ 
                    job_id: testJobId, 
                    transcript 
                });
                break;

            case 'speech':
                const speechService = new SpeechAnalyzerService();
                result = await speechService.execute({ 
                    job_id: testJobId, 
                    transcript 
                });
                break;

            case 'opening':
                const openingService = new OpeningAnalyzerService();
                result = await openingService.execute({ 
                    job_id: testJobId, 
                    transcript 
                });
                break;

            case 'content':
                const contentService = new ContentAnalyzerService();
                result = await contentService.execute({ 
                    job_id: testJobId, 
                    transcript 
                });
                break;

            case 'closing':
                const closingService = new ClosingAnalyzerService();
                result = await closingService.execute({ 
                    job_id: testJobId, 
                    transcript 
                });
                break;

            case 'cta':
                const ctaService = new CTADetectorService();
                result = await ctaService.execute({ 
                    job_id: testJobId, 
                    transcript 
                });
                break;

            case 'compliance':
                const complianceService = new ComplianceCheckerService();
                result = await complianceService.execute({ 
                    job_id: testJobId, 
                    transcript 
                });
                break;

            case 'topics':
                const topicsService = new TopicCoverageService();
                result = await topicsService.execute({ 
                    job_id: testJobId, 
                    transcript 
                });
                break;

            case 'all':
                // Run all services sequentially
                const allResults = await runAllServices(testJobId, transcript);
                // Return directly for 'all' case
                return NextResponse.json(allResults);

            default:
                return NextResponse.json({
                    success: false,
                    error: {
                        code: 'UNKNOWN_SERVICE',
                        message: `Unknown service: ${serviceName}. Valid options: validator, speech, opening, content, closing, cta, compliance, topics, all`
                    }
                }, { status: 400 });
        }

        return NextResponse.json({
            success: true,
            service: serviceName,
            jobId: testJobId,
            result,
            totalTime: Date.now() - startTime
        });

    } catch (error: any) {
        console.error('Test analysis error:', error);
        return NextResponse.json({
            success: false,
            error: {
                code: 'ANALYSIS_ERROR',
                message: error.message,
                stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
            }
        }, { status: 500 });
    }
}

// ============================================================================
// HELPERS
// ============================================================================

async function runAllServices(jobId: string, transcript: string) {
    const results: any = {
        jobId,
        transcriptLength: transcript.length,
        wordCount: transcript.split(/\s+/).length,
        services: {}
    };

    // 1. Validator
    console.log('Running validator...');
    const validatorService = new SeminarValidatorService();
    results.services.validator = await validatorService.execute({ 
        job_id: jobId, 
        transcript 
    });

    if (!results.services.validator.data?.should_continue) {
        return {
            ...results,
            stopped: true,
            reason: 'Validation failed'
        };
    }

    // 2-8. Run analysis services in parallel
    console.log('Running analysis services...');
    const [speech, opening, content, closing, cta, compliance, topics] = await Promise.all([
        new SpeechAnalyzerService().execute({ job_id: jobId, transcript }),
        new OpeningAnalyzerService().execute({ job_id: jobId, transcript }),
        new ContentAnalyzerService().execute({ job_id: jobId, transcript }),
        new ClosingAnalyzerService().execute({ job_id: jobId, transcript }),
        new CTADetectorService().execute({ job_id: jobId, transcript }),
        new ComplianceCheckerService().execute({ job_id: jobId, transcript }),
        new TopicCoverageService().execute({ job_id: jobId, transcript })
    ]);

    // Format results as array for UI
    const serviceResults = [
        { service: 'SeminarValidator', ...results.services.validator },
        { service: 'SpeechAnalyzer', ...speech },
        { service: 'OpeningAnalyzer', ...opening },
        { service: 'ContentAnalyzer', ...content },
        { service: 'ClosingAnalyzer', ...closing },
        { service: 'CTADetector', ...cta },
        { service: 'ComplianceChecker', ...compliance },
        { service: 'TopicCoverage', ...topics }
    ];

    // Calculate overall score (out of 100)
    // Only include analysis services (not validator which is pass/fail)
    const scores = [];
    
    if (opening.success && opening.data?.percentage_score) {
        scores.push({ name: 'Opening', score: opening.data.percentage_score });
    }
    if (content.success && content.data?.percentage_score) {
        scores.push({ name: 'Content', score: content.data.percentage_score });
    }
    if (closing.success && closing.data?.percentage_score) {
        scores.push({ name: 'Closing', score: closing.data.percentage_score });
    }
    if (cta.success && cta.data?.percentage_score) {
        scores.push({ name: 'CTA', score: cta.data.percentage_score });
    }
    if (topics.success && topics.data?.coverage_percentage) {
        scores.push({ name: 'Topics', score: topics.data.coverage_percentage });
    }
    if (speech.success && speech.data?.speech_fluency_score) {
        scores.push({ name: 'Speech', score: speech.data.speech_fluency_score });
    }
    if (compliance.success && compliance.data?.compliance_status) {
        const compScore = compliance.data.compliance_status === 'PASS' ? 100 : 
                         compliance.data.compliance_status === 'WARNING' ? 70 : 50;
        scores.push({ name: 'Compliance', score: compScore });
    }

    // Calculate average of all valid scores
    const averageScore = scores.length > 0 
        ? Math.round(scores.reduce((sum, s) => sum + s.score, 0) / scores.length) 
        : 0;

    // Debug: Log the scores being averaged
    console.log('Score calculation:', {
        scores: scores.map(s => `${s.name}: ${s.score}%`),
        average: averageScore
    });

    return {
        summary: {
            totalScore: averageScore,
            maxPossible: 100,
            percentage: averageScore,
            complianceStatus: compliance.data?.compliance_status || 'UNKNOWN',
            servicesRun: serviceResults.filter(s => s.success).length,
            servicesFailed: serviceResults.filter(s => !s.success).length,
            scoreBreakdown: scores // Include breakdown for debugging
        },
        results: serviceResults
    };
}

// ============================================================================
// GET - Show API documentation
// ============================================================================

export async function GET() {
    return NextResponse.json({
        name: 'Test Analysis API',
        description: 'Simple endpoint to test individual analysis services',
        endpoints: {
            POST: {
                description: 'Run analysis service',
                body: {
                    serviceName: 'validator | speech | opening | content | closing | cta | compliance | topics | all',
                    transcript: 'string (required) - The seminar transcript text',
                    jobId: 'string (optional) - Job ID for tracking, auto-generated if not provided'
                },
                examples: {
                    testSpeech: {
                        serviceName: 'speech',
                        transcript: 'Your transcript here...',
                        jobId: 'test-123'
                    },
                    testAll: {
                        serviceName: 'all',
                        transcript: 'Your transcript here...'
                    }
                }
            }
        },
        services: {
            validator: { usesAI: true, avgTime: '45s', description: 'Validates if transcript is a financial seminar' },
            speech: { usesAI: false, avgTime: '1s', description: 'Analyzes filler words and repetitive phrases' },
            opening: { usesAI: true, avgTime: '60s', description: 'Analyzes seminar opening (first 15%)' },
            content: { usesAI: true, avgTime: '90s', description: 'Analyzes main content (middle 70%)' },
            closing: { usesAI: true, avgTime: '45s', description: 'Analyzes seminar closing (last 15%)' },
            cta: { usesAI: true, avgTime: '60s', description: 'Detects and analyzes calls-to-action' },
            compliance: { usesAI: true, avgTime: '60s', description: 'Checks SEC/FINRA compliance' },
            topics: { usesAI: true, avgTime: '60s', description: 'Analyzes financial topic coverage' },
            all: { usesAI: true, avgTime: '300-400s', description: 'Runs all services sequentially' }
        }
    });
}
