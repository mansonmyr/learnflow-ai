import { describe, expect, it } from 'vitest';
import { resolveMicrosoftLearnUid, PROVIDER_ADAPTERS, metadataCompleteness } from '../src/domain/providerConnectors';

describe('Microsoft Learn official API adapter (live, public API)', () => {
  it('resolves a Learn course URL slug and retrieves confirmed-API metadata', { timeout: 60_000 }, async () => {
    // From https://learn.microsoft.com/en-us/training/modules/<slug>
    const uid = await resolveMicrosoftLearnUid('experiment-azure-machine-learning');
    console.log('resolved uid:', uid);
    expect(uid).toBe('learn.wwl.experiment-azure-machine-learning');

    const adapter = PROVIDER_ADAPTERS.find((a) => a.id === 'microsoft_learn');
    expect(adapter?.fetchViaApi).toBeTruthy();
    const meta = await adapter!.fetchViaApi!(uid!);
    console.log('title:', meta.title);
    console.log('duration:', meta.durationText, '| minutes:', meta.durationMinutes);
    console.log('lessons:', meta.lessonTitles.length, '| completeness:', JSON.stringify(metadataCompleteness(meta)));
    expect(meta.title).toBe('Experiment with Azure Machine Learning');
    expect(meta.dataUsePermission).toBe('confirmed_api');
    expect(meta.retrievalMethod).toBe('official_api');
    expect(meta.durationMinutes).toBe(66);
    expect(meta.lessonTitles.length).toBeGreaterThan(0);
    const c = metadataCompleteness(meta);
    expect(c.metadataComplete).toBeGreaterThan(50);
  });
});
