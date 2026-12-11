import * as React from "react";
import NewWindow from "rc-new-window";
import {DockContext, DockContextType, FloatPosition, PanelData} from "./DockData";
import {DockPanel} from "./DockPanel";
import {mapElementToScreenRect, mapWindowToElement} from "rc-new-window/lib/ScreenPosition";


// StrictMode replays mount and unmount on the same instance. Keep the popup
// open until React has had a chance to remount it in the same commit.
class PopupWindow extends NewWindow {
  private attached = false;
  private started = false;

  componentDidMount() {
    this.attached = true;
    if (!this.started) {
      this.started = true;
      this.released = false;
      super.componentDidMount();
    }
  }

  componentWillUnmount() {
    this.attached = false;
    queueMicrotask(() => {
      if (!this.attached) {
        this.started = false;
        super.componentWillUnmount();
      }
    });
  }
}

interface Props {
  panelData: PanelData;
  onReturn: (panel: PanelData, rect?: FloatPosition) => void;
}

export class WindowPanel extends React.PureComponent<Props, {mounted: boolean}> {
  static contextType = DockContextType;

  context!: DockContext;
  _window: Window;
  state = {mounted: false};

  componentDidMount() {
    // NewWindow reads DockLayout's root ref on mount. The ref is attached after its children mount.
    this.setState({mounted: true});
  }

  onOpen = (popup: Window) => {
    this._window = popup;
  };

  onUnload = () => {
    const {panelData, onReturn} = this.props;
    const rect = mapWindowToElement(this.context.getRootElement(), this._window);
    onReturn(panelData, rect && rect.width > 0 && rect.height > 0 ? rect : undefined);
  };

  onBlock = () => {
    this.props.onReturn(this.props.panelData);
  };

  initPopupInnerRect = () => {
    let {panelData} = this.props;
    return mapElementToScreenRect(this.context.getRootElement(), {
      left: panelData.x,
      top: panelData.y,
      width: panelData.w,
      height: panelData.h
    }) as any;
  };


  render(): React.ReactNode {
    if (!this.state.mounted) {
      return null;
    }
    let {panelData} = this.props;

    let {w, h} = panelData;

    return <PopupWindow copyStyles={true}
                        onOpen={this.onOpen}
                        onClose={this.onUnload}
                        onBlock={this.onBlock}
                        initPopupInnerRect={this.initPopupInnerRect}
                        width={w}
                        height={h}
    >
      <div className='dock-wbox'>
        <DockPanel size={panelData.size} panelData={panelData} key={panelData.id}/>
      </div>
    </PopupWindow>;
  }
}
