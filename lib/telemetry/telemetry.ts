// import { ApplicationInsights } from '@microsoft/applicationinsights-web'; 
// Note: server-side we use 'applicationinsights' npm package usually, or 'next-applicationinsights'
// For this scaffolding, we'll create a simple wrapper that logs to console in Dev and could use AppInsights in Prod.

const IS_PROD = process.env.NODE_ENV === 'production';

export class TelemetryService {
    
    constructor() {
        if (IS_PROD) {
            // Init App Insights
            // appInsights.setup(process.env.APPLICATIONINSIGHTS_CONNECTION_STRING).start();
        }
    }

    trackEvent(name: string, properties?: Record<string, any>) {
        if (IS_PROD) {
            // appInsights.defaultClient.trackEvent({ name, properties });
        } else {
            console.log(`[Telemetry] Event: ${name}`, properties);
        }
    }

    trackException(exception: Error) {
        if (IS_PROD) {
            // appInsights.defaultClient.trackException({ exception });
        } else {
            console.error(`[Telemetry] Exception:`, exception);
        }
    }
}

export const telemetry = new TelemetryService();
