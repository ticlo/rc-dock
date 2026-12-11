import * as React from 'react';
import {act} from 'react';
import {DockLayout} from '../../src/DockLayout';
import type {LayoutBase, PanelData} from '../../src/DockData';
import {layout, tab} from '../fixtures';
import {mouse, render} from './render';

const style: React.CSSProperties = {position: 'absolute', inset: 0};
const loadTab = ({id}: {id: string}) => tab(id);

it('keeps tabs when a docking target has disappeared', async () => {
  const dock = React.createRef<DockLayout>();
  const changed = vi.fn();
  await render(<DockLayout ref={dock} defaultLayout={layout()} onLayoutChange={changed} style={style}/>);
  const before = dock.current.saveLayout();
  await act(async () => dock.current.dockMove({id: 'a'}, 'former-target', 'middle'));
  expect(dock.current.saveLayout()).toEqual(before);
  expect(changed).not.toHaveBeenCalled();
});

it.each(['right', 'bottom'] as const)('preserves panel sizes after rejecting a %s split', async (direction) => {
  const dock = React.createRef<DockLayout>();
  const data = layout();
  data.dockbox.children[0].size = 350;
  data.dockbox.children[1].size = 650;
  const changed = vi.fn();
  await render(<DockLayout ref={dock} layout={data} loadTab={loadTab} onLayoutChange={changed} style={style}/>);
  const before = dock.current.saveLayout();
  await act(async () => dock.current.dockMove(dock.current.find('left') as PanelData, 'right', direction));
  expect(changed).toHaveBeenCalledOnce();
  expect(dock.current.saveLayout()).toEqual(before);
});

it('fits a floating panel when loading a layout with unnamed root boxes', async () => {
  const dock = React.createRef<DockLayout>();
  await render(<DockLayout ref={dock} defaultLayout={layout()} loadTab={loadTab} style={style}/>);
  await act(async () => dock.current.loadLayout({
    dockbox: {mode: 'horizontal', children: [{id: 'docked', tabs: [{id: 'a'}]}]},
    floatbox: {mode: 'float', children: [{id: 'floating', x: 9000, y: 20, w: 300, h: 200, tabs: [{id: 'b'}]}]},
  }));
  const saved = dock.current.saveLayout();
  expect(saved.dockbox.children.map(panel => panel.id)).toEqual(['docked']);
  expect(saved.floatbox.children.map(panel => panel.id)).toEqual(['floating']);
  expect((dock.current.find('floating') as PanelData).x).toBeLessThan(dock.current.getLayoutSize().width);
});

it.each([false, true])('closes tabs in a controlled floating panel (protect first tab=%s)', async (protect) => {
  const dock = React.createRef<DockLayout>();
  const changes: string[] = [];
  function Owner() {
    const [data, setData] = React.useState<LayoutBase>(() => ({
      ...layout(),
      floatbox: {mode: 'float', children: [{id: 'floating', x: 10, y: 10, w: 300, h: 200, tabs: [tab('one'), tab('two')]}]},
    }));
    return <DockLayout ref={dock} layout={data} loadTab={loadTab} style={style} onLayoutChange={(next, id, direction) => {
      if (direction === 'remove') changes.push(id);
      if (!protect || id !== 'one') setData(next);
    }}/>;
  }
  const container = await render(<Owner/>);
  const close = container.querySelector<HTMLElement>('.dock-fbox .dock-panel-max-btn + .dock-tab-close-btn');
  await act(async () => close.click());
  expect(changes).toEqual(['one', 'two']);
  const panels = dock.current.saveLayout().floatbox.children as PanelData[];
  expect(panels.map(panel => panel.tabs.map(item => item.id))).toEqual(protect ? [['one']] : []);
});

function initialDock(id: string): LayoutBase {
  return {
    dockbox: {mode: 'horizontal', id: 'root', children: [
      {id, activeId: id + '-b', tabs: [tab(id + '-a'), tab(id + '-b')]},
    ]},
  };
}

it.each([
  {kind: 'tab', controlled: false, reject: ''},
  {kind: 'panel', controlled: false, reject: ''},
  {kind: 'tab', controlled: true, reject: ''},
  {kind: 'panel', controlled: true, reject: ''},
  {kind: 'tab', controlled: true, reject: 'source'},
  {kind: 'panel', controlled: true, reject: 'destination'},
])('transfers a $kind across docks (controlled=$controlled, rejected by "$reject")', async ({kind, controlled, reject}) => {
  const source = React.createRef<DockLayout>();
  const destination = React.createRef<DockLayout>();
  function Owner({id, dock, top}: {id: string, dock: React.RefObject<DockLayout>, top: number}) {
    const [data, setData] = React.useState(() => initialDock(id));
    const props = controlled ? {layout: data, onLayoutChange: id === reject ? () => {} : setData} : {defaultLayout: data};
    return <DockLayout {...props} ref={dock} loadTab={loadTab} dockId="shared"
                       style={{position: 'absolute', left: 0, top, width: 400, height: 175}}/>;
  }
  const container = await render(<>
    <Owner id="source" dock={source} top={0}/>
    <Owner id="destination" dock={destination} top={190}/>
  </>);
  const from = container.querySelector<HTMLElement>(kind === 'panel'
    ? '[data-dockid="source"] .dock-bar' : '[data-node-key="source-a"] .drag-initiator');
  const to = container.querySelector('[data-node-key="destination-a"] .drag-initiator');
  const start = from.getBoundingClientRect();
  const end = to.getBoundingClientRect();
  const previousSource = source.current.saveLayout();
  const previousDestination = destination.current.saveLayout();
  await mouse(from, 'mousedown', start.left + 5, start.top + 6);
  await mouse(document, 'mousemove', start.left + 15, start.top + 6);
  await mouse(document, 'mousemove', end.left + 5, end.top + 6);
  await mouse(document, 'mousemove', end.left + 6, end.top + 6);
  await mouse(document, 'mouseup', end.left + 6, end.top + 6);

  if (reject) {
    expect(source.current.saveLayout()).toEqual(previousSource);
    expect(destination.current.saveLayout()).toEqual(previousDestination);
  } else {
    expect(source.current.find('source-a')).toBeUndefined();
    expect(destination.current.find('source-a')).toMatchObject({parent: {id: 'destination'}});
    expect(Boolean(source.current.find('source-b'))).toBe(kind === 'tab');
    expect(Boolean(destination.current.find('source-b'))).toBe(kind === 'panel');
  }
});
