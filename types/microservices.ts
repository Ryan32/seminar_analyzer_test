// ============================================================================
// MICROSERVICES TYPE DEFINITIONS
// Shared types for all analysis services
// ============================================================================

// ============================================================================
// BASE TYPES
// ============================================================================

export interface ServiceRequest {
    job_id: string;
}

export interface ServiceResponse<T> {
    success: boolean;
    data?: T;
    error?: ServiceError;
    processing_time_ms: number;
}

export interface ServiceError {
    code: string;
    message: string;
    details?: any;
}

// ============================================================================
// VALIDATION TYPES
// ============================================================================

export interface SeminarValidation {
    id?: string;
    job_id: string;
    is_financial_seminar: boolean;
    should_continue_analysis: boolean;
    validation_reason: string;
    confidence_score: number;
    detected_topics?: string[];
    ai_model_used: string;
    ai_tokens_used: number;
    processing_time_ms: number;
    created_at: string;
}

export interface ValidationResponse {
    validation: SeminarValidation;
    should_continue: boolean;
    reason: string;
}

// ============================================================================
// SPEECH ANALYSIS TYPES
// ============================================================================

export interface RepetitivePhrase {
    phrase: string;
    count: number;
    severity?: string;
}

export interface SpeechAnalysis {
    id: string;
    job_id: string;
    um_count: number;
    uh_count: number;
    like_count: number;
    you_know_count: number;
    so_count: number;
    basically_count: number;
    actually_count: number;
    right_filler_count: number;
    total_filler_words: number;
    filler_words_per_minute: number;
    filler_percentage: number;
    repetitive_phrases: RepetitivePhrase[];
    most_repeated_phrase?: string;
    max_phrase_repetition?: number;
    speech_fluency_score: number;
    filler_severity: string;
    repetition_severity: string;
    score_deduction: number;
    strengths: string[];
    weaknesses: string[];
    recommendations: string[];
    overall_assessment: string;
    processing_time_ms: number;
    created_at: string;
}

// ============================================================================
// OPENING ANALYSIS TYPES
// ============================================================================

export interface OpeningAnalysis {
    id?: string;
    job_id: string;
    hook_score: number;
    introduction_score: number;
    credibility_score: number;
    purpose_score: number;
    agenda_score: number;
    total_score: number;
    max_possible_score: number;
    percentage_score: number;
    has_strong_hook: boolean;
    establishes_credibility: boolean;
    clear_purpose: boolean;
    has_agenda: boolean;
    hook_type?: string;
    hook_description?: string;
    credibility_elements: string[];
    strengths: string[];
    weaknesses: string[];
    recommendations: string[];
    overall_assessment: string;
    ai_model_used: string;
    ai_tokens_used: number;
    processing_time_ms: number;
    created_at: string;
}

// ============================================================================
// CONTENT ANALYSIS TYPES
// ============================================================================

export interface ContentAnalysis {
    id?: string;
    job_id: string;
    educational_value_score: number;
    structure_flow_score: number;
    value_proposition_score: number;
    engagement_score: number;
    total_score: number;
    max_possible_score: number;
    percentage_score: number;
    concepts_explained_clearly: boolean;
    provides_actionable_advice: boolean;
    uses_examples: boolean;
    logical_flow: boolean;
    addresses_pain_points: boolean;
    differentiates_advisor: boolean;
    maintains_engagement: boolean;
    content_depth: string;
    key_topics_covered: string[];
    strengths: string[];
    weaknesses: string[];
    recommendations: string[];
    overall_assessment: string;
    ai_model_used: string;
    ai_tokens_used: number;
    processing_time_ms: number;
    created_at: string;
}

// ============================================================================
// CLOSING ANALYSIS TYPES
// ============================================================================

export interface ClosingAnalysis {
    id?: string;
    job_id: string;
    summary_score: number;
    value_reinforcement_score: number;
    next_steps_score: number;
    cta_presence_score: number;
    urgency_score: number;
    total_score: number;
    max_possible_score: number;
    percentage_score: number;
    has_summary: boolean;
    reinforces_value: boolean;
    clear_next_steps: boolean;
    has_cta: boolean;
    creates_urgency: boolean;
    summary_quality: string;
    cta_type?: string;
    cta_description?: string;
    urgency_elements: string[];
    strengths: string[];
    weaknesses: string[];
    recommendations: string[];
    overall_assessment: string;
    ai_model_used: string;
    ai_tokens_used: number;
    processing_time_ms: number;
    created_at: string;
}

// ============================================================================
// CTA ANALYSIS TYPES
// ============================================================================

export interface DetectedCTA {
    cta_text: string;
    cta_type: string;
    location: string;
    specificity_score: number;
    urgency_score: number;
    clarity_score: number;
    is_primary: boolean;
    is_relevant: boolean;
}

export interface CTAAnalysis {
    id?: string;
    job_id: string;
    total_relevant_ctas: number;
    total_irrelevant_ctas: number;
    cta_density: number;
    appointment_ctas: number;
    contact_ctas: number;
    action_item_ctas: number;
    referral_ctas: number;
    survey_feedback_ctas: number;
    has_primary_cta: boolean;
    primary_cta_clear: boolean;
    average_specificity_score: number;
    average_urgency_score: number;
    average_clarity_score: number;
    opening_ctas: number;
    middle_ctas: number;
    closing_ctas: number;
    detected_ctas: DetectedCTA[];
    cta_placement_score: number;
    cta_clarity_score: number;
    cta_relevance_score: number;
    total_score: number;
    max_possible_score: number;
    percentage_score: number;
    strengths: string[];
    weaknesses: string[];
    recommendations: string[];
    overall_assessment: string;
    ai_model_used: string;
    ai_tokens_used: number;
    processing_time_ms: number;
    created_at: string;
}

// ============================================================================
// COMPLIANCE ANALYSIS TYPES
// ============================================================================

export interface ComplianceIssue {
    issue_type: string;
    severity: string;
    description: string;
    quote?: string;
    recommendation: string;
}

export interface ComplianceAnalysis {
    id?: string;
    job_id: string;
    compliance_status: string;
    risk_level: string;
    overall_risk_score: number;
    guaranteed_returns_mentioned: boolean;
    performance_promises_made: boolean;
    missing_critical_disclosures: boolean;
    misleading_statements_found: boolean;
    inadequate_risk_disclosure: boolean;
    inappropriate_product_mentions: boolean;
    unlicensed_activity_indicated: boolean;
    red_flag_count: number;
    warning_count: number;
    info_count: number;
    red_flag_details: ComplianceIssue[];
    warning_details: ComplianceIssue[];
    info_details: ComplianceIssue[];
    score_deduction: number;
    strengths: string[];
    areas_for_improvement: string[];
    recommendations: string[];
    overall_assessment: string;
    ai_model_used: string;
    ai_tokens_used: number;
    processing_time_ms: number;
    created_at: string;
}

// ============================================================================
// TOPIC COVERAGE TYPES
// ============================================================================

export interface TopicDetail {
    topic_name: string;
    covered: boolean;
    depth_score: number;
    quality_assessment: string;
    key_points: string[];
}

export interface TopicCoverageAnalysis {
    id?: string;
    job_id: string;
    retirement_planning_covered: boolean;
    retirement_planning_depth: number;
    tax_strategies_covered: boolean;
    tax_strategies_depth: number;
    estate_planning_covered: boolean;
    estate_planning_depth: number;
    investment_strategies_covered: boolean;
    investment_strategies_depth: number;
    income_planning_covered: boolean;
    income_planning_depth: number;
    healthcare_ltc_covered: boolean;
    healthcare_ltc_depth: number;
    social_security_covered: boolean;
    social_security_depth: number;
    insurance_strategies_covered: boolean;
    insurance_strategies_depth: number;
    topics_covered: number;
    total_topics: number;
    coverage_percentage: number;
    well_covered_topics: number;
    poorly_covered_topics: number;
    overall_depth_score: number;
    score_adjustment: number;
    topic_balance: string;
    strengths: string[];
    gaps: string[];
    recommendations: string[];
    overall_assessment: string;
    ai_model_used: string;
    ai_tokens_used: number;
    processing_time_ms: number;
    created_at: string;
}
