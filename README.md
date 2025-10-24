# Seminar Coach v3 - Analysis Testing

A Next.js application for testing AI-powered analysis services for financial advisor seminars.

## What It Does

This application analyzes financial advisor seminar transcripts using Azure OpenAI (GPT-4o) across 8 different analysis services:

1. **SeminarValidator** - Validates if the transcript is actually a financial seminar
2. **SpeechAnalyzer** - Analyzes filler words and repetitive phrases (no AI, regex-based)
3. **OpeningAnalyzer** - Analyzes the opening/introduction (first 15%)
4. **ContentAnalyzer** - Analyzes the main content (middle 70%)
5. **ClosingAnalyzer** - Analyzes the closing section (last 15%)
6. **CTADetector** - Detects calls-to-action throughout the seminar
7. **ComplianceChecker** - Checks for compliance issues
8. **TopicCoverage** - Analyzes topic coverage and key concepts

## Prerequisites

- Node.js 18+ and npm
- Azure OpenAI access with a GPT-4o deployment

## Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure Azure OpenAI:**
   
   Create or update `.env.local` with your Azure OpenAI credentials:
   ```
   AZURE_OPENAI_API_KEY=your_api_key_here
   AZURE_OPENAI_ENDPOINT=https://your-resource.openai.azure.com/
   AZURE_OPENAI_DEPLOYMENT_NAME=your-deployment-name
   ```

3. **Run the development server:**
   ```bash
   npm run dev
   ```

4. **Open the application:**
   
   Navigate to [http://localhost:3000](http://localhost:3000)

## How to Use

1. Click the "Run Analysis Test" button on the home page
2. The app will load the sample transcript from `/public/test-data/sample-transcript.json`
3. All 8 analysis services will run in parallel
4. Results will display showing:
   - Overall score and compliance status
   - Individual service results with execution times
   - Detailed JSON output for each service (click to expand)

## Sample Data

A sample financial advisor seminar transcript is included in `/public/test-data/sample-transcript.json`. This is an AWS Transcribe formatted transcript with approximately 181,000 lines.

## Project Structure

```
seminar_coach_v3/
├── app/
│   ├── api/
│   │   └── test-analysis/
│   │       └── route.ts          # API endpoint for running analysis
│   ├── layout.tsx                # Root layout
│   ├── globals.css               # Global styles
│   └── page.tsx                  # Main test interface
├── services/                     # All 8 analysis services
│   ├── base-service.ts           # Abstract base class
│   ├── seminar-validator.service.ts
│   ├── speech-analyzer.service.ts
│   ├── opening-analyzer.service.ts
│   ├── content-analyzer.service.ts
│   ├── closing-analyzer.service.ts
│   ├── cta-detector.service.ts
│   ├── compliance-checker.service.ts
│   └── topic-coverage.service.ts
├── lib/
│   └── utils/
│       └── artifact-db.ts        # Stubbed database functions (no-ops)
├── types/
│   └── transcript.types.ts       # TypeScript type definitions
└── public/
    └── test-data/
        └── sample-transcript.json # Sample AWS Transcribe transcript
```

## Important Notes

- **Database operations are stubbed:** All database save operations are no-ops that only log what would be saved. No actual database is required or used.
- **Azure OpenAI configuration:** The services use the `resourceName` approach (not baseURL) for Azure OpenAI configuration
- **Execution times:** Most AI services take 2-6 seconds. The speech analyzer (regex-based) completes in ~10ms.
- **Sample transcript:** The included transcript is very large (181,251 lines). You can replace it with your own AWS Transcribe formatted JSON.

## Troubleshooting

**"Resource not found" error:**
- Verify your Azure OpenAI endpoint, API key, and deployment name in `.env.local`
- Ensure your deployment is using GPT-4o or compatible model

**Services failing:**
- Check the browser console and terminal for detailed error logs
- Each service logs with structured JSON including timestamps and error details

**Transcript loading fails:**
- Ensure `/public/test-data/sample-transcript.json` exists
- Check that the transcript is in AWS Transcribe JSON format

## Development

This is a testing/development application. Database functionality has been intentionally stubbed out to allow testing the analysis services without any database setup.

For production use, you would need to:
1. Implement actual database operations in `lib/utils/artifact-db.ts`
2. Uncomment and configure Supabase client in `services/base-service.ts`
3. Add authentication and authorization
4. Implement proper error handling and monitoring
