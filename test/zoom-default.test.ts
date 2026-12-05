import { describe, it, expect, beforeEach } from 'vitest';
import manifest from '../package.json';
import { zoomConfigMessage, type ConfigReader } from '../src/host/viewConfig';
import { getZoom, resetZoom, setDefaultZoom, zoomIn, zoomOut } from '../src/webview/ui/zoom';

function reader(values: Record<string, unknown>): ConfigReader {
  return {
    get<T>(key: string, def: T): T {
      return key in values ? (values[key] as T) : def;
    }
  };
}

const zoomVar = () => document.documentElement.style.getPropertyValue('--omd-zoom');

describe('omd.zoom.default setting', () => {
  it('is contributed next to the outline setting, 50–200 in steps of 10, default 100', () => {
    const props = manifest.contributes.configuration.properties as Record<string, Record<string, unknown>>;
    expect(props['omd.zoom.default']).toMatchObject({
      type: 'number',
      default: 100,
      minimum: 50,
      maximum: 200,
      multipleOf: 10
    });
  });

  it('reaches the webview as a zoomConfig message', () => {
    expect(zoomConfigMessage(reader({ default: 120 }))).toEqual({ type: 'zoomConfig', defaultZoom: 120 });
  });

  it('defaults to 100 when unset', () => {
    expect(zoomConfigMessage(reader({}))).toEqual({ type: 'zoomConfig', defaultZoom: 100 });
  });
});

describe('initial zoom from the default', () => {
  beforeEach(() => setDefaultZoom(100));

  it('starts the document at the configured zoom', () => {
    setDefaultZoom(120);
    expect(getZoom()).toBe(120);
    expect(zoomVar()).toBe('1.2');
  });

  it('zoom buttons work from the default and reset returns to it', () => {
    setDefaultZoom(120);
    zoomIn();
    expect(getZoom()).toBe(130);
    zoomOut();
    zoomOut();
    expect(getZoom()).toBe(110);
    resetZoom();
    expect(getZoom()).toBe(120);
  });

  it('snaps out-of-range and off-step values like setZoom', () => {
    setDefaultZoom(300);
    expect(getZoom()).toBe(200);
    setDefaultZoom(10);
    expect(getZoom()).toBe(50);
    setDefaultZoom(124);
    expect(getZoom()).toBe(120);
    resetZoom();
    expect(getZoom()).toBe(120);
  });

  it('falls back to 100 for a non-numeric value', () => {
    setDefaultZoom(Number.NaN);
    expect(getZoom()).toBe(100);
  });
});
