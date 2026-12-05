import * as React from 'react';
import {act} from 'react';
import {page} from 'vitest/browser';
import {DockLayout} from '../../src/DockLayout';
import type {LayoutBase, PanelData, TabData} from '../../src/DockData';
import {layout, tab} from '../fixtures';
import {render} from './render';

const style: React.CSSProperties = {position: 'absolute', inset: 0};

async function clickTab(container: HTMLElement, id: string) {
  const element = container.querySelector(`.dock-tab[data-node-key="${id}"] > .dock-tab-btn`);
  await act(async () => page.elementLocator(element).click());
}

describe('DockLayout examples', () => {
  it.each([false, true])('keeps full-height content usable across panel changes (cached=%s)', async (cached) => {
    let dock: DockLayout;
    const data = layout();
    const panel = data.dockbox.children[0] as PanelData;
    panel.tabs = panel.tabs.map((item) => ({
      ...item,
      cached,
      content: (
        <div data-fill-tab={item.id} style={{position: 'relative', width: '100%', height: '100%'}}>
          <button style={{position: 'absolute', right: 0, bottom: 0}}>Bottom of {item.id}</button>
        </div>
      ),
    }));
    const container = await render(
      <DockLayout
        ref={(ref) => {
          dock = ref;
        }}
        defaultLayout={data}
        style={style}
      />
    );

    async function expectContentFillsPanel(id: string) {
      const content = container.querySelector<HTMLElement>(`[data-fill-tab="${id}"]`);
      const viewport = content.closest('.dock');
      const bounds = content.getBoundingClientRect();
      const panelBounds = viewport.getBoundingClientRect();
      const headerBounds = viewport.querySelector('.dock-bar').getBoundingClientRect();
      expect(bounds.height).toBeGreaterThan(0);
      expect(bounds.top).toBeCloseTo(headerBounds.bottom, 0);
      expect(bounds.bottom).toBeCloseTo(panelBounds.bottom, 0);
      expect(bounds.width).toBeCloseTo(panelBounds.width, 0);
      await act(async () => page.elementLocator(content.querySelector('button')).click());
    }

    await expectContentFillsPanel('a');
    await clickTab(container, 'b');
    await expectContentFillsPanel('b');
    await act(async () => {
      container.style.height = '720px';
    });
    await expectContentFillsPanel('b');
    await act(async () => dock.dockMove(dock.find('b') as TabData, null, 'float'));
    await expectContentFillsPanel('b');
    await act(async () => dock.dockMove((dock.find('b') as TabData).parent, null, 'maximize'));
    await expectContentFillsPanel('b');
    await act(async () => dock.dockMove((dock.find('b') as TabData).parent, null, 'maximize'));
    await expectContentFillsPanel('b');
  });

  it('switches tabs and closes an active tab (basic)', async () => {
    let dock: DockLayout;
    const changed = vi.fn();
    const container = await render(
      <DockLayout
        ref={(ref) => {
          dock = ref;
        }}
        defaultLayout={layout()}
        onLayoutChange={changed}
        style={style}
      />
    );
    await clickTab(container, 'b');
    expect((dock.find('left') as PanelData).activeId).toBe('b');
    expect(changed).toHaveBeenLastCalledWith(expect.any(Object), 'b', 'active');
    const close = container.querySelector('.dock-tab[data-node-key="b"] .dock-tab-close-btn');
    await act(async () => page.elementLocator(close).click());
    expect(dock.find('b')).toBeUndefined();
    expect((dock.find('left') as PanelData).activeId).toBe('a');
    expect(changed).toHaveBeenLastCalledWith(expect.any(Object), 'b', 'remove');
  });

  it('saves and restores layout after a tab is moved (save-layout)', async () => {
    let dock: DockLayout;
    await render(
      <DockLayout
        ref={(ref) => {
          dock = ref;
        }}
        defaultLayout={layout()}
        style={style}
      />
    );
    const saved = dock.saveLayout();
    await act(async () => dock.dockMove(dock.find('a') as TabData, 'right', 'middle'));
    expect((dock.find('a') as TabData).parent.id).toBe('right');
    await act(async () => dock.loadLayout(saved));
    expect((dock.find('a') as TabData).parent.id).toBe('left');
    expect(dock.saveLayout()).toEqual(saved);
  });

  it.each([
    {id: 'new', sizes: [280, 420, 300]},
    {id: 'a', sizes: [280, 420, 300]},
    {id: 'c', sizes: [280, 120]},
  ])('matches the root box drop preview when docking tab $id', async ({id, sizes}) => {
    let dock: DockLayout;
    const data = layout();
    data.dockbox.children[0].size = 400;
    data.dockbox.children[1].size = 600;
    const container = await render(
      <DockLayout
        ref={(ref) => { dock = ref; }}
        defaultLayout={data}
        style={style}
      />
    );
    const root = container.querySelector<HTMLElement>('.dock-box[data-dockid="root"]');
    const source = id === 'new' ? tab(id) : dock.find(id) as TabData;
    await act(async () => dock.setDropRect(root, 'right', source));
    const previewWidth = container.querySelector('.dock-drop-indicator').getBoundingClientRect().width;
    await act(async () => dock.dockMove(source, 'root', 'right'));

    expect(dock.saveLayout().dockbox.children.map(({size}) => size)).toEqual(sizes);
    const panel = root.querySelector('.dock-panel:last-child');
    expect(panel.getAttribute('data-dockid')).toBe((dock.find(source.id) as TabData).parent.id);
    // The final split has dividers, so it can be a few pixels narrower than the preview.
    expect(Math.abs(panel.getBoundingClientRect().width - previewWidth)).toBeLessThan(4);
  });

  it('keeps the floating panel editable after a controlled owner rejects a nested box dock', async () => {
    let dock: DockLayout;
    const changed = vi.fn<(next: LayoutBase) => void>();
    const data: LayoutBase = {
      dockbox: {
        mode: 'horizontal',
        children: [
          {
            id: 'nested', mode: 'vertical', size: 500,
            children: [{tabs: [tab('a')]}, {tabs: [tab('b')]}],
          },
          {size: 500, tabs: [tab('c')]},
        ],
      },
      floatbox: {
        mode: 'float',
        children: [{id: 'floating', size: 250, x: 40, y: 40, w: 200, h: 150, tabs: [tab('d')]}],
      },
    };
    await render(
      <DockLayout
        ref={(ref) => { dock = ref; }}
        layout={data}
        loadTab={({id}) => tab(id)}
        onLayoutChange={changed}
        style={style}
      />
    );
    const saved = dock.saveLayout();
    await act(async () => dock.dockMove(dock.find('floating') as PanelData, 'nested', 'left'));

    expect(changed).toHaveBeenCalledOnce();
    expect(changed.mock.lastCall[0].dockbox.children.map(({size}) => size)).toEqual([150, 350, 500]);
    expect(dock.saveLayout()).toEqual(saved);

    await act(async () => { dock.updateTab('d', tab('edited')); });
    const edited = changed.mock.lastCall[0];
    expect(edited.dockbox).toEqual(saved.dockbox);
    expect(edited.floatbox.children).toEqual([
      {...saved.floatbox.children[0], activeId: 'edited', tabs: [{id: 'edited'}]},
    ]);
  });

  it('updates tab content and selection through the public API (adv-tab-update)', async () => {
    let dock: DockLayout;
    const container = await render(
      <DockLayout
        ref={(ref) => {
          dock = ref;
        }}
        defaultLayout={layout()}
        style={style}
      />
    );
    await act(async () => {
      expect(dock.updateTab('b', tab('b', {content: <strong>Updated content</strong>}))).toBe(true);
    });
    expect((dock.find('left') as PanelData).activeId).toBe('b');
    expect(container.querySelector('#rc-tabs-test-panel-b').textContent).toBe('Updated content');
    expect(dock.updateTab('missing', tab('missing'))).toBe(false);
  });

  it.each([false, true])('lets a controlled owner accept or reject removal (accepted=%s)', async (accepted) => {
    let dock: DockLayout;
    const changed = vi.fn();
    function Controlled() {
      const [data, setData] = React.useState<LayoutBase>(() => ({dockbox: layout().dockbox}));
      return (
        <DockLayout
          ref={(ref) => {
            dock = ref;
          }}
          layout={data}
          loadTab={({id}) => tab(id)}
          onLayoutChange={(next, id, direction) => {
            changed(id, direction);
            if (accepted) setData(next);
          }}
          style={style}
        />
      );
    }
    await render(<Controlled />);
    await act(async () => dock.dockMove(dock.find('a') as TabData, null, 'remove'));
    expect(changed).toHaveBeenCalledWith('a', 'remove');
    expect(Boolean(dock.find('a'))).toBe(!accepted);
  });

  it('preserves cached component state when moving between panels (tab-cache)', async () => {
    let dock: DockLayout;
    function Counter() {
      const [count, setCount] = React.useState(0);
      return <button onClick={() => setCount(count + 1)}>Count {count}</button>;
    }
    const data = layout();
    const cachedTab = (data.dockbox.children[0] as PanelData).tabs[0];
    cachedTab.cached = true;
    cachedTab.content = <Counter />;
    const container = await render(
      <DockLayout
        ref={(ref) => {
          dock = ref;
        }}
        defaultLayout={data}
        style={style}
      />
    );
    await act(async () => page.elementLocator(container.querySelector('#rc-tabs-test-panel-a button')).click());
    await act(async () => dock.dockMove(dock.find('a') as TabData, 'right', 'middle'));
    expect(container.querySelector('#rc-tabs-test-panel-a button').textContent).toBe('Count 1');
    expect((dock.find('a') as TabData).parent.id).toBe('right');
  });
});
