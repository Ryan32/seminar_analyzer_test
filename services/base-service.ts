// ============================================================================
// BASE SERVICE CLASS
// Version: 2.0.0
// Date: 2025-10-07
// Description: Base class for all microservices with common functionality
// STUB MODE: Database operations disabled for testing
// ============================================================================

import { ServiceRequest, ServiceResponse } from '@/types/microservices';

export interface ServiceConfig {
    serviceName: string;
    maxRetries?: number;
    timeoutMs?: number;
    enableLogging?: boolean;
}

export abstract class BaseService<TRequest extends ServiceRequest, TResponse> {
    protected serviceName: string;
    protected maxRetries: number;
    protected timeoutMs: number;
    protected enableLogging: boolean;

    constructor(config: ServiceConfig) {
        this.serviceName = config.serviceName;
        this.maxRetries = config.maxRetries ?? 3;
        this.timeoutMs = config.timeoutMs ?? 60000; // 60 seconds default
        this.enableLogging = config.enableLogging ?? true;
    }

    /**
     * Main entry point for service execution
     */
    async execute(request: TRequest): Promise<ServiceResponse<TResponse>> {
        const startTime = Date.now();

        try {
            this.log('info', `Starting ${this.serviceName}`, { job_id: request.job_id });

            // Validate request (stubbed - always passes)
            await this.validateRequest(request);

            // Execute service logic with retry
            const result = await this.executeWithRetry(request);

            // Save results to database (stubbed - no-op)
            await this.saveResults(request.job_id, result);

            const processingTime = Date.now() - startTime;

            this.log('success', `Completed ${this.serviceName}`, {
                job_id: request.job_id,
                processing_time_ms: processingTime
            });

            return {
                success: true,
                data: result,
                processing_time_ms: processingTime
            };

        } catch (error: any) {
            const processingTime = Date.now() - startTime;

            this.log('error', `Failed ${this.serviceName}`, {
                job_id: request.job_id,
                error: error.message,
                processing_time_ms: processingTime
            });

            return {
                success: false,
                error: {
                    code: error.code || 'SERVICE_ERROR',
                    message: error.message,
                    details: error.details
                },
                processing_time_ms: processingTime
            };
        }
    }

    /**
     * Execute with automatic retry logic
     */
    private async executeWithRetry(request: TRequest): Promise<TResponse> {
        let lastError: Error | null = null;

        for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
            try {
                this.log('debug', `Attempt ${attempt}/${this.maxRetries}`, {
                    job_id: request.job_id
                });

                // Execute with timeout
                const result = await this.withTimeout(
                    this.process(request),
                    this.timeoutMs
                );

                return result;

            } catch (error: any) {
                lastError = error;

                if (attempt < this.maxRetries && this.isRetryable(error)) {
                    const delayMs = this.getRetryDelay(attempt);
                    this.log('warn', `Retrying after ${delayMs}ms`, {
                        job_id: request.job_id,
                        attempt,
                        error: error.message
                    });
                    await this.delay(delayMs);
                } else {
                    throw error;
                }
            }
        }

        throw lastError;
    }

    /**
     * Execute promise with timeout
     */
    private async withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
        return Promise.race([
            promise,
            new Promise<T>((_, reject) =>
                setTimeout(() => reject(new Error('Service timeout')), timeoutMs)
            )
        ]);
    }

    /**
     * Check if error is retryable
     */
    protected isRetryable(error: any): boolean {
        // Retry on network errors, rate limits, timeouts
        const retryableCodes = ['ECONNRESET', 'ETIMEDOUT', 'RATE_LIMIT', '429'];
        return retryableCodes.some(code =>
            error.code === code || error.message?.includes(code)
        );
    }

    /**
     * Get delay for retry (exponential backoff)
     */
    protected getRetryDelay(attempt: number): number {
        return Math.min(1000 * Math.pow(2, attempt - 1), 10000); // Max 10 seconds
    }

    /**
     * Delay helper
     */
    protected delay(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Logging helper
     */
    protected log(
        level: 'debug' | 'info' | 'warn' | 'error' | 'success',
        message: string,
        data?: any
    ): void {
        if (!this.enableLogging) return;

        const logEntry = {
            timestamp: new Date().toISOString(),
            service: this.serviceName,
            level,
            message,
            ...data
        };

        switch (level) {
            case 'error':
                console.error(JSON.stringify(logEntry));
                break;
            case 'warn':
                console.warn(JSON.stringify(logEntry));
                break;
            case 'debug':
                console.debug(JSON.stringify(logEntry));
                break;
            default:
                console.log(JSON.stringify(logEntry));
        }
    }

    /**
     * Update job status (STUB)
     */
    protected async updateJobStatus(
        jobId: string,
        status: string,
        additionalData?: any
    ): Promise<void> {
        // Stub: No database interaction
        this.log('debug', `[STUB] Would update job ${jobId} status to ${status}`, additionalData);
    }

    /**
     * Extract quotes from analysis (helper method) (STUB)
     */
    protected async extractAndSaveQuotes(
        jobId: string,
        section: string,
        quotes: Array<{
            text: string;
            reason: string;
            sentiment: 'positive' | 'neutral' | 'negative';
            score_impact?: number;
            is_top_strength?: boolean;
            is_top_weakness?: boolean;
        }>
    ): Promise<void> {
        // Stub: No database interaction
        this.log('debug', `[STUB] Would save ${quotes?.length || 0} quotes for section ${section}, job ${jobId}`);
    }

    // ============================================================================
    // ABSTRACT METHODS - Must be implemented by subclasses
    // ============================================================================

    /**
     * Validate the service request
     */
    protected abstract validateRequest(request: TRequest): Promise<void>;

    /**
     * Process the request and return results
     */
    protected abstract process(request: TRequest): Promise<TResponse>;

    /**
     * Save results to database
     */
    protected abstract saveResults(jobId: string, result: TResponse): Promise<void>;
}

// ============================================================================
// ERROR CLASSES
// ============================================================================

export class ValidationError extends Error {
    constructor(message: string, public details?: any) {
        super(message);
        this.name = 'ValidationError';
    }
}

export class ProcessingError extends Error {
    constructor(message: string, public code?: string, public details?: any) {
        super(message);
        this.name = 'ProcessingError';
    }
}

export class DatabaseError extends Error {
    constructor(message: string, public details?: any) {
        super(message);
        this.name = 'DatabaseError';
    }
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Calculate percentage score
 */
export function calculatePercentage(score: number, maxScore: number): number {
    if (maxScore === 0) return 0;
    return Math.round((score / maxScore) * 100 * 100) / 100; // Round to 2 decimals
}

/**
 * Determine letter grade from percentage
 */
export function getLetterGrade(percentage: number): string {
    if (percentage >= 94) return 'A';
    if (percentage >= 90) return 'A-';
    if (percentage >= 87) return 'B+';
    if (percentage >= 83) return 'B';
    if (percentage >= 80) return 'B-';
    if (percentage >= 77) return 'C+';
    if (percentage >= 73) return 'C';
    if (percentage >= 70) return 'C-';
    if (percentage >= 67) return 'D+';
    if (percentage >= 63) return 'D';
    if (percentage >= 60) return 'D-';
    return 'F';
}

/**
 * Sanitize text for database storage
 */
export function sanitizeText(text: string): string {
    return text
        .replace(/[\x00-\x08\x0B-\x0C\x0E-\x1F\x7F]/g, '') // Remove control characters
        .trim();
}

/**
 * Extract word count from transcript
 */
export function getWordCount(text: string): number {
    return text.trim().split(/\s+/).length;
}

/**
 * Calculate duration in seconds from transcript timestamps
 */
export function calculateDuration(transcript: string): number | null {
    // Look for timestamp pattern like [00:45:30]
    const timestamps = transcript.match(/\[(\d{2}):(\d{2}):(\d{2})\]/g);
    if (!timestamps || timestamps.length === 0) return null;

    const lastTimestamp = timestamps[timestamps.length - 1];
    const match = lastTimestamp.match(/\[(\d{2}):(\d{2}):(\d{2})\]/);

    if (match) {
        const hours = parseInt(match[1]);
        const minutes = parseInt(match[2]);
        const seconds = parseInt(match[3]);
        return hours * 3600 + minutes * 60 + seconds;
    }

    return null;
}
