// ============================================================================
// STUB ARTIFACT DATABASE UTILITIES
// No-op functions to satisfy service imports without DB interaction
// ============================================================================

export async function saveRecommendations(
    jobId: string,
    category: string,
    recommendations: Array<{
        recommendation: string;
        priority: number;
        category: string;
    }>
) {
    // Stub: No database interaction
    console.log(`[STUB] Would save ${recommendations?.length || 0} recommendations for job ${jobId}`);
}

export async function saveRepetitivePhrases(
    jobId: string,
    phrases: Array<{
        phrase: string;
        count: number;
        severity?: string;
    }>
) {
    // Stub: No database interaction
    console.log(`[STUB] Would save ${phrases?.length || 0} repetitive phrases for job ${jobId}`);
}

export async function saveFillerWordInstances(
    jobId: string,
    fillerCounts: { [word: string]: number }
) {
    // Stub: No database interaction
    console.log(`[STUB] Would save ${Object.keys(fillerCounts || {}).length} filler word types for job ${jobId}`);
}

export async function saveComplianceIssues(
    jobId: string,
    issues: Array<{
        issue_type: string;
        severity: string;
        description: string;
        quote?: string;
        recommendation: string;
    }>
) {
    // Stub: No database interaction
    console.log(`[STUB] Would save ${issues?.length || 0} compliance issues for job ${jobId}`);
}

export async function saveDetectedCTAs(
    jobId: string,
    ctas: Array<{
        cta_text: string;
        cta_type: string;
        location: string;
        specificity_score: number;
        urgency_score: number;
        clarity_score: number;
        is_primary: boolean;
        is_relevant: boolean;
    }>
) {
    // Stub: No database interaction
    console.log(`[STUB] Would save ${ctas?.length || 0} CTAs for job ${jobId}`);
}

export async function saveTopicDetails(
    jobId: string,
    topics: Array<{
        topic_name: string;
        covered: boolean;
        depth_score: number;
        quality_assessment: string;
        key_points: string[];
    }>
) {
    // Stub: No database interaction
    console.log(`[STUB] Would save ${topics?.length || 0} topic details for job ${jobId}`);
}

export async function saveSupportingQuotes(
    jobId: string,
    section: string,
    quotes: Array<{
        quote_text: string;
        context?: string;
        relevance_score?: number;
    }>
) {
    // Stub: No database interaction
    console.log(`[STUB] Would save ${quotes?.length || 0} supporting quotes for section ${section}, job ${jobId}`);
}
