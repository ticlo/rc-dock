import * as React from 'react';
import {act} from 'react';
import {DockLayout} from '../../src/DockLayout';
import type {LayoutBase, PanelData} from '../../src/DockData';
import {layout, tab} from '../fixtures';
import {render, unmount} from './render';

const style: React.CSSProperties = {position: 'absolute', inset: 0};

function layoutWithWindows(ids = ['popup']): LayoutBase {
  return {
    dockbox: layout().dockbox,
    windowbox: {
      mode: 'window',
      children: ids.map((id) => ({id, x: 50, y: 60, w: 320, h: 240, tabs: [tab(id + '-tab')]})),
    },
  };
}

describe('initial window panels', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(['defaultLayout', 'layout'] as const)('opens from %s', async (prop) => {
    const open = vi.spyOn(window, 'open');
    await render(<DockLayout {...{[prop]: layoutWithWindows()}} style={style}/>);

    expect(open).toHaveBeenCalledTimes(1);
    const popup = open.mock.results[0].value as Window;
    expect(popup?.document.querySelector('.dock-wbox')?.textContent).toContain('Content popup-tab');

    await unmount();
    expect(popup.closed).toBe(true);
  });

  it('returns the panel to the floating layer when the browser blocks the initial popup', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const container = await render(<DockLayout defaultLayout={layoutWithWindows()} style={style}/>);

    expect(open).toHaveBeenCalledTimes(1);
    const panel = container.querySelector('.dock-fbox [data-dockid="popup"]');
    expect(panel?.textContent ?? '').toContain('Content popup-tab');
  });

  it('returns the current panel when its tab is updated during popup close', async () => {
    const dock = React.createRef<DockLayout>();
    const open = vi.spyOn(window, 'open');
    await render(<DockLayout ref={dock} defaultLayout={layoutWithWindows()} style={style}/>);
    const popup = open.mock.results[0].value as Window;
    popup.addEventListener('beforeunload', () => dock.current.updateTab('popup-tab', tab('popup-tab', {title: 'Updated'})));
    await act(async () => popup.close());
    expect(dock.current.saveLayout().windowbox.children).toEqual([]);
    expect(dock.current.find('popup-tab')).toMatchObject({title: 'Updated', parent: {parent: {mode: 'float'}}});
  });

  it('returns all blocked popups in one controlled layout change', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const onLayoutChange = vi.fn<(layout: LayoutBase) => void>();
    const ids = ['first-popup', 'second-popup'];

    function ControlledLayout() {
      const [data, setData] = React.useState(() => layoutWithWindows(ids));
      return <DockLayout layout={data} loadTab={({id}) => tab(id)} style={style} onLayoutChange={(next) => {
        onLayoutChange(next);
        setData(next);
      }}/>;
    }

    const container = await render(<ControlledLayout/>);

    expect(open).toHaveBeenCalledTimes(ids.length);
    expect(onLayoutChange).toHaveBeenCalledTimes(1);
    expect(onLayoutChange.mock.calls[0][0].windowbox.children).toEqual([]);
    for (const id of ids) {
      const panel = container.querySelector(`.dock-fbox [data-dockid="${id}"]`);
      expect(panel?.textContent ?? '').toContain('Content ' + id + '-tab');
    }
  });

  it.each(['restored', 'opened after mount'] as const)(
    'opens once and returns a popup that was %s in StrictMode', async (source) => {
      const open = vi.spyOn(window, 'open');
      const dock = React.createRef<DockLayout>();
      const initialLayout = layoutWithWindows();
      if (source === 'opened after mount') {
        initialLayout.floatbox = {...initialLayout.windowbox, mode: 'float'};
        delete initialLayout.windowbox;
      }
      const container = await render(
        <React.StrictMode>
          <DockLayout ref={dock} defaultLayout={initialLayout} style={style}/>
        </React.StrictMode>
      );
      if (source === 'opened after mount') {
        const panel = dock.current.find('popup') as PanelData;
        await act(async () => dock.current.dockMove(panel, null, 'new-window'));
      }

      const popup = open.mock.results.at(-1).value as Window;
      expect(popup?.document.querySelector('.dock-wbox')?.textContent).toContain('Content popup-tab');
      expect(container.querySelector('.dock-fbox [data-dockid="popup"]')).toBeNull();
      await act(async () => popup.close());

      expect.soft(open).toHaveBeenCalledTimes(1);
      const panel = container.querySelector('.dock-fbox [data-dockid="popup"]');
      expect(panel?.textContent ?? '').toContain('Content popup-tab');
    }
  );
});
