'use client';

import { useState } from 'react';

export default function Home() {
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedService, setExpandedService] = useState<string | null>(null);

  const runTest = async () => {
    setLoading(true);
    setError(null);
    setResults(null);

    try {
      // First, fetch the sample transcript
      const transcriptResponse = await fetch('/test-data/sample-transcript.json');
      if (!transcriptResponse.ok) {
        throw new Error('Failed to load sample transcript');
      }
      const transcript = await transcriptResponse.json();

      // Then run the analysis
      const response = await fetch('/api/test-analysis', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          serviceName: 'all',
          transcript: transcript,
        }),
      });

      if (!response.ok) {
        throw new Error('Analysis failed');
      }

      const data = await response.json();
      setResults(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const toggleService = (serviceName: string) => {
    setExpandedService(expandedService === serviceName ? null : serviceName);
  };

  return (
    <div style={{ padding: '40px', maxWidth: '1200px', margin: '0 auto' }}>
      <h1 style={{ fontSize: '32px', marginBottom: '10px' }}>Seminar Coach - Analysis Testing</h1>
      <p style={{ color: '#666', marginBottom: '30px' }}>
        Test all analysis services with sample financial advisor seminar transcript
      </p>

      <button
        onClick={runTest}
        disabled={loading}
        style={{
          padding: '12px 24px',
          fontSize: '16px',
          backgroundColor: loading ? '#ccc' : '#0070f3',
          color: 'white',
          border: 'none',
          borderRadius: '6px',
          cursor: loading ? 'not-allowed' : 'pointer',
          marginBottom: '30px',
        }}
      >
        {loading ? 'Running Analysis...' : 'Run Analysis Test'}
      </button>

      {error && (
        <div
          style={{
            padding: '16px',
            backgroundColor: '#fee',
            border: '1px solid #fcc',
            borderRadius: '6px',
            marginBottom: '20px',
          }}
        >
          <strong>Error:</strong> {error}
        </div>
      )}

      {results && (
        <div>
          <h2 style={{ fontSize: '24px', marginBottom: '20px', fontWeight: 'bold' }}>Analysis Results</h2>

          {results.summary && (
            <div
              style={{
                padding: '24px',
                backgroundColor: '#f8fafc',
                border: '2px solid #e2e8f0',
                borderRadius: '12px',
                marginBottom: '30px',
              }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '20px' }}>
                <div>
                  <div style={{ fontSize: '14px', color: '#64748b', marginBottom: '4px' }}>Overall Score</div>
                  <div style={{ fontSize: '32px', fontWeight: 'bold', color: '#0f172a' }}>
                    {results.summary.totalScore}<span style={{ fontSize: '20px', color: '#64748b' }}>/100</span>
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '14px', color: '#64748b', marginBottom: '4px' }}>Grade</div>
                  <div style={{ fontSize: '32px', fontWeight: 'bold', color: 
                    results.summary.percentage >= 90 ? '#10b981' :
                    results.summary.percentage >= 80 ? '#3b82f6' :
                    results.summary.percentage >= 70 ? '#f59e0b' : '#ef4444'
                  }}>
                    {results.summary.percentage >= 90 ? 'A' :
                     results.summary.percentage >= 80 ? 'B' :
                     results.summary.percentage >= 70 ? 'C' :
                     results.summary.percentage >= 60 ? 'D' : 'F'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '14px', color: '#64748b', marginBottom: '4px' }}>Compliance</div>
                  <div style={{ 
                    fontSize: '18px', 
                    fontWeight: '600',
                    padding: '6px 12px',
                    borderRadius: '6px',
                    display: 'inline-block',
                    backgroundColor:
                      results.summary.complianceStatus === 'PASS' ? '#dcfce7' :
                      results.summary.complianceStatus === 'WARNING' ? '#fef3c7' : '#fee2e2',
                    color:
                      results.summary.complianceStatus === 'PASS' ? '#166534' :
                      results.summary.complianceStatus === 'WARNING' ? '#92400e' : '#991b1b',
                  }}>
                    {results.summary.complianceStatus}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '14px', color: '#64748b', marginBottom: '4px' }}>Services</div>
                  <div style={{ fontSize: '18px', fontWeight: '600', color: '#0f172a' }}>
                    {results.summary.servicesRun} / {results.summary.servicesRun + results.summary.servicesFailed}
                    {results.summary.servicesFailed > 0 && (
                      <span style={{ color: '#ef4444', fontSize: '14px', marginLeft: '8px' }}>
                        ({results.summary.servicesFailed} failed)
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          <h3 style={{ fontSize: '18px', marginBottom: '15px', fontWeight: '600', color: '#475569' }}>
            Individual Service Results
          </h3>

          {results.results.map((result: any) => (
            <div
              key={result.service}
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                marginBottom: '12px',
                overflow: 'hidden',
                backgroundColor: 'white',
                boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
              }}
            >
              <div
                onClick={() => toggleService(result.service)}
                style={{
                  padding: '16px',
                  backgroundColor: result.success ? '#ffffff' : '#fef2f2',
                  cursor: 'pointer',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  borderLeft: `4px solid ${result.success ? '#10b981' : '#ef4444'}`,
                }}
              >
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <strong style={{ fontSize: '16px', color: '#0f172a' }}>{result.service}</strong>
                    <span style={{ 
                      fontSize: '12px', 
                      padding: '2px 8px', 
                      borderRadius: '4px',
                      backgroundColor: result.success ? '#dcfce7' : '#fee2e2',
                      color: result.success ? '#166534' : '#991b1b',
                      fontWeight: '500'
                    }}>
                      {result.success ? 'SUCCESS' : 'FAILED'}
                    </span>
                  </div>
                  <div style={{ marginTop: '6px', display: 'flex', gap: '16px', fontSize: '13px', color: '#64748b' }}>
                    <span>⏱️ {result.duration}</span>
                    {result.data?.percentage_score !== undefined && (
                      <span style={{ fontWeight: '600', color: '#0f172a' }}>
                        Score: {result.data.percentage_score}%
                      </span>
                    )}
                    {result.data?.coverage_percentage !== undefined && (
                      <span style={{ fontWeight: '600', color: '#0f172a' }}>
                        Coverage: {result.data.coverage_percentage}%
                      </span>
                    )}
                    {result.data?.speech_fluency_score !== undefined && (
                      <span style={{ fontWeight: '600', color: '#0f172a' }}>
                        Fluency: {result.data.speech_fluency_score}%
                      </span>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: '20px' }}>
                  {expandedService === result.service ? '▼' : '▶'}
                </div>
              </div>

              {expandedService === result.service && result.data && (
                <div
                  style={{
                    padding: '20px',
                    backgroundColor: '#f8fafc',
                    borderTop: '1px solid #e2e8f0',
                  }}
                >
                  <pre
                    style={{
                      whiteSpace: 'pre-wrap',
                      wordWrap: 'break-word',
                      fontSize: '12px',
                      fontFamily: 'ui-monospace, monospace',
                      backgroundColor: '#ffffff',
                      padding: '16px',
                      borderRadius: '6px',
                      border: '1px solid #e2e8f0',
                      maxHeight: '500px',
                      overflow: 'auto',
                      lineHeight: '1.5',
                    }}
                  >
                    {JSON.stringify(result.data, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
