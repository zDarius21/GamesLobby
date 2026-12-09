import { CHECK_EVERY_MS, compareVersions, needsCheck, parseRelease, parseVersion } from '../version';

describe('parseVersion', () => {
  it('legge tag e versioni', () => {
    expect(parseVersion('v9.0')).toEqual([9, 0]);
    expect(parseVersion('9.0.0')).toEqual([9, 0, 0]);
    expect(parseVersion('V10.2-beta')).toEqual([10, 2]);
    expect(parseVersion('ultima')).toBeNull();
  });
});

describe('compareVersions', () => {
  it('tratta le parti mancanti come 0', () => {
    expect(compareVersions('v9.0', '9.0.0')).toBe(0);
  });
  it('confronta numericamente, non come testo', () => {
    expect(compareVersions('v10.0', '9.0.0')).toBeGreaterThan(0);
    expect(compareVersions('v9.1', '9.0.0')).toBeGreaterThan(0);
    expect(compareVersions('v9.0.1', '9.0.0')).toBeGreaterThan(0);
    expect(compareVersions('v8.2', '9.0.0')).toBeLessThan(0);
  });
});

describe('parseRelease', () => {
  it("prende l'APK allegato", () => {
    const r = parseRelease({
      tag_name: 'v9.1',
      name: '',
      html_url: 'https://github.com/x/y/releases/tag/v9.1',
      body: ' Novità ',
      assets: [
        { name: 'notes.txt', browser_download_url: 'https://a/notes.txt' },
        { name: 'GamesLobby.apk', browser_download_url: 'https://a/GamesLobby.apk', size: 48347350 },
      ],
    });
    expect(r).toEqual({
      tag: 'v9.1',
      name: 'v9.1',
      pageUrl: 'https://github.com/x/y/releases/tag/v9.1',
      apkUrl: 'https://a/GamesLobby.apk',
      apkSize: 48347350,
      notes: 'Novità',
    });
  });
  it('scarta risposte non valide', () => {
    expect(parseRelease({ message: 'API rate limit exceeded' })).toBeNull();
    expect(parseRelease(null)).toBeNull();
  });
});

describe('needsCheck', () => {
  it('richiede la release se non è mai stata controllata o se il controllo è vecchio', () => {
    expect(needsCheck(null, 1000)).toBe(true);
    expect(needsCheck(0, CHECK_EVERY_MS - 1)).toBe(false);
    expect(needsCheck(0, CHECK_EVERY_MS)).toBe(true);
  });
});
