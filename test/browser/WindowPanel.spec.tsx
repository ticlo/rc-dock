import * as React from 'react';
import {DockLayout} from '../../src/DockLayout';
import type {LayoutBase} from '../../src/DockData';
import {layout, tab} from '../fixtures';
import {render} from './render';

const style: React.CSSProperties = {position: 'absolute', inset: 0};

function layoutWithWindow(): LayoutBase {
  return {
    dockbox: layout().dockbox,
    windowbox: {
      mode: 'window',
      children: [{id: 'popup', x: 50, y: 60, w: 320, h: 240, tabs: [tab('popup-tab')]}],
    },
  };
}

describe('initial window panels', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(['defaultLayout', 'layout'] as const)('opens from %s', async (prop) => {
    const open = vi.spyOn(window, 'open');
    await render(<DockLayout {...{[prop]: layoutWithWindow()}} style={style}/>);

    expect(open).toHaveBeenCalledTimes(1);
    const popup = open.mock.results[0].value as Window;
    expect(popup?.document.querySelector('.dock-wbox')?.textContent).toContain('Content popup-tab');
  });

  it('returns the panel to the floating layer when the browser blocks the initial popup', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const container = await render(<DockLayout defaultLayout={layoutWithWindow()} style={style}/>);

    expect(open).toHaveBeenCalledTimes(1);
    const panel = container.querySelector('.dock-fbox [data-dockid="popup"]');
    expect(panel?.textContent).toContain('Content popup-tab');
  });
});
