// ============================================================================
// SPEECH ANALYSIS SERVICE
// Version: 2.0.0
// Date: 2025-10-07
// Description: Analyzes speech patterns (filler words, repetition)
// Points: Up to -30 deduction (0 to -30)
// ============================================================================

import {
    BaseService,
    ValidationError,
    ProcessingError,
    getWordCount
} from './base-service';
import {
    ServiceRequest,
    SpeechAnalysis,
    RepetitivePhrase
} from '@/types/microservices';
import { saveRepetitivePhrases, saveFillerWordInstances, saveRecommendations } from '@/lib/utils/artifact-db';

// ============================================================================
// TYPES
// ============================================================================

interface SpeechAnalysisRequest extends ServiceRequest {
    transcript: string;
}

// ============================================================================
// SERVICE IMPLEMENTATION
// ============================================================================

export class SpeechAnalyzerService extends BaseService<SpeechAnalysisRequest, SpeechAnalysis> {
    private repetitivePhrases: RepetitivePhrase[] = []; // Store phrases for artifact persistence
    private fillerWordCounts: { [word: string]: number } = {}; // Store filler counts for artifact persistence

    constructor() {
        super({
            serviceName: 'SpeechAnalyzer',
            maxRetries: 1,
            timeoutMs: 15000,
            enableLogging: true
        });
    }

    protected async validateRequest(request: SpeechAnalysisRequest): Promise<void> {
        if (!request.job_id) {
            throw new ValidationError('job_id is required');
        }
        if (!request.transcript) {
            throw new ValidationError('transcript is required');
        }
        // Stub: Skip database validation
        this.log('debug', `[STUB] Would validate job ${request.job_id} in database`);
    }

    protected async process(request: SpeechAnalysisRequest): Promise<SpeechAnalysis> {
        const startTime = Date.now();
        const text = request.transcript.toLowerCase();
        const wordCount = getWordCount(request.transcript);

        const um_count = this.countPattern(text, /\bum\b/g);
        const uh_count = this.countPattern(text, /\buh\b/g);
        const like_count = this.countPattern(text, /\blike\b/g);
        const you_know_count = this.countPattern(text, /\byou know\b/g);
        const so_count = this.countPattern(text, /\bso\b/g);
        const basically_count = this.countPattern(text, /\bbasically\b/g);
        const actually_count = this.countPattern(text, /\bactually\b/g);
        const right_filler_count = this.countPattern(text, /\bright\b/g);

        const total_filler_words = um_count + uh_count + like_count + you_know_count +
            so_count + basically_count + actually_count + right_filler_count;

        const estimated_minutes = wordCount / 150;
        const filler_words_per_minute = estimated_minutes > 0 ? total_filler_words / estimated_minutes : 0;
        const filler_percentage = wordCount > 0 ? (total_filler_words / wordCount) * 100 : 0;

        const repetitive_phrases = this.detectRepetitivePhrases(text);
        const speech_fluency_score = this.calculateSpeechFluencyScore(filler_words_per_minute, repetitive_phrases.length);
        const score_deduction = this.calculateDeduction(speech_fluency_score);

        // Store for artifact persistence
        this.repetitivePhrases = repetitive_phrases;
        this.fillerWordCounts = {
            'um': um_count,
            'uh': uh_count,
            'like': like_count,
            'you know': you_know_count,
            'so': so_count,
            'basically': basically_count,
            'actually': actually_count,
            'right': right_filler_count
        };

        return {
            id: '',
            job_id: request.job_id,
            um_count, uh_count, like_count, you_know_count, so_count,
            basically_count, actually_count, right_filler_count,
            total_filler_words,
            filler_words_per_minute: Math.round(filler_words_per_minute * 10) / 10,
            filler_percentage: Math.round(filler_percentage * 100) / 100,
            repetitive_phrases,
            most_repeated_phrase: repetitive_phrases.length > 0 ? repetitive_phrases[0].phrase : undefined,
            max_phrase_repetition: repetitive_phrases.length > 0 ? repetitive_phrases[0].count : undefined,
            speech_fluency_score,
            filler_severity: this.getFillerSeverity(filler_words_per_minute),
            repetition_severity: this.getRepetitionSeverity(repetitive_phrases.length),
            score_deduction,
            strengths: this.generateStrengths(filler_words_per_minute, repetitive_phrases.length),
            weaknesses: this.generateWeaknesses(filler_words_per_minute, repetitive_phrases.length),
            recommendations: this.generateRecommendations(filler_words_per_minute, repetitive_phrases.length, { um_count, uh_count, like_count }),
            overall_assessment: this.generateAssessment(filler_words_per_minute, repetitive_phrases.length),
            processing_time_ms: Date.now() - startTime,
            created_at: new Date().toISOString()
        };
    }

    protected async saveResults(jobId: string, result: SpeechAnalysis): Promise<void> {
        // Stub: No database interaction
        this.log('debug', `[STUB] Would save speech analysis for job ${jobId}`);
    }

    private countPattern(text: string, pattern: RegExp): number {
        const matches = text.match(pattern);
        return matches ? matches.length : 0;
    }

    private detectRepetitivePhrases(text: string): RepetitivePhrase[] {
        const phraseMap: Map<string, number[]> = new Map();
        const words = text.split(/\s+/);
        for (let length = 3; length <= 5; length++) {
            for (let i = 0; i <= words.length - length; i++) {
                const phrase = words.slice(i, i + length).join(' ');
                if (this.isCommonPhrase(phrase) || phrase.length < 10) continue;
                if (!phraseMap.has(phrase)) phraseMap.set(phrase, []);
                phraseMap.get(phrase)!.push(i);
            }
        }
        const repetitivePhrases: RepetitivePhrase[] = [];
        phraseMap.forEach((positions, phrase) => {
            if (positions.length >= 3) {
                repetitivePhrases.push({ phrase, count: positions.length, positions });
            }
        });
        return repetitivePhrases.sort((a, b) => b.count - a.count).slice(0, 5);
    }

    private isCommonPhrase(phrase: string): boolean {
        const common = ['and then', 'so that', 'you know', 'i think', 'in the', 'to the', 'of the', 'at the', 'for the', 'with the', 'on the', 'is the', 'we have', 'we are', 'this is', 'that is', 'and so', 'but i', 'if you', 'when you', 'what i'];
        return common.includes(phrase.toLowerCase());
    }

    private calculateSpeechFluencyScore(fillersPerMin: number, repetitiveCount: number): number {
        let score = 100;
        if (fillersPerMin > 8) score -= 40;
        else if (fillersPerMin > 5) score -= 25;
        else if (fillersPerMin > 3) score -= 15;
        else if (fillersPerMin > 1) score -= 5;
        if (repetitiveCount > 5) score -= 20;
        else if (repetitiveCount > 3) score -= 15;
        else if (repetitiveCount > 1) score -= 10;
        return Math.max(0, score);
    }

    private calculateDeduction(fluencyScore: number): number {
        const deduction = -((100 - fluencyScore) / 100) * 30;
        return Math.max(-30, Math.round(deduction));
    }

    private getFillerSeverity(fillersPerMin: number): 'low' | 'moderate' | 'high' | 'severe' {
        if (fillersPerMin > 8) return 'severe';
        if (fillersPerMin > 5) return 'high';
        if (fillersPerMin > 3) return 'moderate';
        return 'low';
    }

    private getRepetitionSeverity(repetitiveCount: number): 'low' | 'moderate' | 'high' | 'severe' {
        if (repetitiveCount > 5) return 'severe';
        if (repetitiveCount > 3) return 'high';
        if (repetitiveCount > 1) return 'moderate';
        return 'low';
    }

    private generateStrengths(fillersPerMin: number, repetitiveCount: number): string[] {
        const strengths: string[] = [];
        if (fillersPerMin < 2) strengths.push('Excellent speech fluency with minimal filler words');
        else if (fillersPerMin < 3) strengths.push('Good speech fluency with low filler word usage');
        if (repetitiveCount === 0) strengths.push('Excellent language variety - no repetitive phrases detected');
        else if (repetitiveCount < 2) strengths.push('Good language variety with minimal repetition');
        if (fillersPerMin < 3 && repetitiveCount < 2) strengths.push('Professional delivery and communication style');
        return strengths;
    }

    private generateWeaknesses(fillersPerMin: number, repetitiveCount: number): string[] {
        const weaknesses: string[] = [];
        if (fillersPerMin > 8) weaknesses.push('Excessive filler words significantly impact professionalism');
        else if (fillersPerMin > 5) weaknesses.push('High filler word usage detracts from message clarity');
        else if (fillersPerMin > 3) weaknesses.push('Moderate filler word usage - room for improvement');
        if (repetitiveCount > 5) weaknesses.push('Excessive phrase repetition makes presentation monotonous');
        else if (repetitiveCount > 3) weaknesses.push('Noticeable phrase repetition affects engagement');
        else if (repetitiveCount > 1) weaknesses.push('Some repetitive phrases could be varied for better impact');
        return weaknesses;
    }

    private generateRecommendations(fillersPerMin: number, repetitiveCount: number, counts: { um_count: number; uh_count: number; like_count: number }): string[] {
        const recs: string[] = [];
        if (fillersPerMin > 5) {
            recs.push('Practice pausing intentionally instead of using filler words');
            recs.push('Record yourself and count fillers to build awareness');
        } else if (fillersPerMin > 3) {
            recs.push('Work on reducing filler words with deliberate pauses');
        }
        if (counts.um_count > 20 || counts.uh_count > 20) {
            recs.push('Um/uh indicates uncertainty - prepare content more thoroughly');
        }
        if (counts.like_count > 30) {
            recs.push('Eliminate casual like from professional presentations');
        }
        if (repetitiveCount > 3) {
            recs.push('Expand vocabulary and vary phrase structure for more engaging delivery');
            recs.push('Prepare multiple ways to express key concepts');
        }
        if (fillersPerMin < 2 && repetitiveCount < 2) {
            recs.push('Excellent speech quality - maintain this professional delivery standard');
        }
        return recs;
    }

    private generateAssessment(fillersPerMin: number, repetitiveCount: number): string {
        if (fillersPerMin < 2 && repetitiveCount < 2) {
            return 'Excellent professional speech delivery with minimal distractions. Communication is clear, confident, and engaging.';
        }
        if (fillersPerMin < 3 && repetitiveCount < 3) {
            return 'Good speech quality with minor areas for improvement. Overall communication is effective and professional.';
        }
        if (fillersPerMin < 5 || repetitiveCount < 4) {
            return 'Moderate speech quality with room for improvement. Some filler words and repetition detract from message clarity.';
        }
        return 'Speech quality needs significant improvement. Excessive filler words and repetitive phrases impact professionalism and audience engagement.';
    }
}

export function createSpeechAnalyzer(): SpeechAnalyzerService {
    return new SpeechAnalyzerService();
}
