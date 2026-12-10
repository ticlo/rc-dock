import * as React from 'react';
import {act} from 'react';
import {page} from 'vitest/browser';
import {DockLayout} from '../../src/DockLayout';
import type {PanelData} from '../../src/DockData';
import {layout, tab} from '../fixtures';
import {mouse, render} from './render';

async function renderDock() {
  let dock: DockLayout;
  const container = await render(
    <DockLayout
      ref={(ref) => { dock = ref; }}
      defaultLayout={layout()}
      dropMode="edge"
      style={{position: 'absolute', inset: 0}}
    />
  );
  const panel = container.querySelector<HTMLElement>('.dock-panel');
  const indicator = container.querySelector<HTMLElement>('.dock-drop-indicator');
  return {dock, container, panel, indicator};
}

describe('drop indicator updates', () => {
  it.each([
    {name: 'rejects a split onto the source panel', target: 'source', group: {floatable: false}, floats: false},
    {name: 'rejects a split when docking is disabled', target: 'other', group: {disableDock: true}, floats: false},
    {name: 'allows a single-tab panel to float', target: 'source', group: {floatable: 'singleTab'}, floats: true},
  ] as const)('$name in edge mode', async ({target, group, floats}) => {
    let dock: DockLayout;
    const container = await render(
      <DockLayout ref={(ref) => { dock = ref; }} dropMode="edge"
                  defaultLayout={{dockbox: {mode: 'horizontal', children: [
                    {id: 'source', tabs: [tab('a', {group: 'dragged'})]},
                    {id: 'other', tabs: [tab('b')]},
                  ]}}}
                  groups={{dragged: group}} style={{position: 'absolute', inset: 0, width: 'min(100%, 90vw)'}}/>
    );
    const saved = dock.saveLayout();
    const header = container.querySelector('[data-dockid="source"] .dock-bar');
    const panel = container.querySelector(`[data-dockid="${target}"]`);
    const start = header.getBoundingClientRect();
    const bounds = panel.getBoundingClientRect();
    await mouse(header, 'mousedown', start.left + 15, start.top + 12);
    await mouse(document, 'mousemove', start.left + 20, start.top + 12);
    await mouse(document, 'mousemove', bounds.left + 40, bounds.top + 100);

    const edge = panel.querySelector('.dock-drop-edge').getBoundingClientRect();
    const x = Math.round(edge.left + edge.width / 2);
    // The edge calculation caps its distance scale at 500 px.
    const y = edge.bottom - 500;
    await mouse(document, 'mousemove', x, y);
    const indicator = container.querySelector('.dock-drop-indicator');
    const preview = getComputedStyle(indicator).display;
    await mouse(document, 'mouseup', x, y);

    expect.soft(preview).toBe(floats ? 'block' : 'none');
    if (floats) {
      expect((dock.find('source') as PanelData).parent.mode).toBe('float');
    } else {
      expect(dock.saveLayout()).toEqual(saved);
    }
  });

  it('handles two removals batched before the first removal is rendered', async () => {
    const {dock, container, panel, indicator} = await renderDock();
    const source = {};
    await act(async () => dock.setDropRect(panel, 'left', source));
    expect(indicator.style.display).toBe('block');

    // Edge drag-over and drag-leave can both remove the same indicator in one update.
    await act(async () => {
      dock.setDropRect(null, 'remove', source);
      dock.setDropRect(null, 'remove', source);
    });

    expect(dock.state.dropRect).toBeNull();
    expect(indicator.style.display).toBe('');
    const tab = container.querySelector('.dock-tab[data-node-key="b"] > .dock-tab-btn');
    await act(async () => page.elementLocator(tab).click());
    expect((dock.find('left') as PanelData).activeId).toBe('b');
  });

  it('preserves a new source indicator when an old source removal is queued after it', async () => {
    const {dock, panel, indicator} = await renderDock();
    const previousSource = {};
    const nextSource = {};
    await act(async () => dock.setDropRect(panel, 'left', previousSource));

    await act(async () => {
      dock.setDropRect(null, 'remove', previousSource);
      dock.setDropRect(panel, 'right', nextSource);
      dock.setDropRect(null, 'remove', previousSource);
    });

    expect(dock.state.dropRect.source).toBe(nextSource);
    expect(dock.state.dropRect.direction).toBe('right');
    expect(indicator.style.display).toBe('block');
  });
});
