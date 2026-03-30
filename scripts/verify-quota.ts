import { checkQuota, trackUsage } from '../shared/lib/cost/quota-manager';
import fs from 'fs/promises';
import path from 'path';

async function verify() {
    console.log("1. Tracking 100 tokens for 'test-model'...");
    await trackUsage('test-model', 100);

    const usageFile = path.join(process.cwd(), 'data', 'token_usage.json');
    const content = await fs.readFile(usageFile, 'utf-8');
    const data = JSON.parse(content);
    
    if (data.breakdown['test-model'] >= 100) {
        console.log("SUCCESS: Usage tracked.");
    } else {
        console.error("FAILURE: Usage not tracked correctly.");
    }

    console.log("2. Checking Quota...");
    try {
        await checkQuota(100);
        console.log("SUCCESS: Quota check passed (under limit).");
    } catch (e) {
        console.error("FAILURE: Quota check failed unexpectedley.", e);
    }

    // Test Exceeded
    console.log("3. Testing Quota Exceeded...");
    try {
        await checkQuota(10000000); // Huge amount
        console.error("FAILURE: Should have thrown error.");
    } catch (e: any) {
        console.log(`SUCCESS: Caught expected error: ${e.message}`);
    }
}

verify().catch(console.error);
