const {ccclass, property} = cc._decorator;

@ccclass
export default class Button extends cc.Component {

    @property
    direction = true;

    start() {
        this.node.on(cc.Node.EventType.TOUCH_START, this.onButtonDown, this, false);
        this.node.on(cc.Node.EventType.MOUSE_DOWN, this.onButtonDown, this, false);
        this.node.on(cc.Node.EventType.TOUCH_END, this.onButtonUp, this, false);
        this.node.on(cc.Node.EventType.TOUCH_CANCEL, this.onButtonUp, this, false);
        this.node.on(cc.Node.EventType.MOUSE_UP, this.onButtonUp, this, false);
        this.node.on(cc.Node.EventType.MOUSE_LEAVE, this.onButtonUp, this, false);
    }

    onButtonDown(event: any) {
        cc.systemEvent.emit('buttonDown', this.direction);
        event.stopPropagationImmediate();
    }

    onButtonUp(event: any) {
        cc.systemEvent.emit('buttonUp', this.direction);
        event.stopPropagationImmediate();
    }

    destroy() {
        this.node.off(cc.Node.EventType.TOUCH_START, this.onButtonDown, this, false);
        this.node.off(cc.Node.EventType.MOUSE_DOWN, this.onButtonDown, this, false);
        this.node.off(cc.Node.EventType.TOUCH_END, this.onButtonUp, this, false);
        this.node.off(cc.Node.EventType.TOUCH_CANCEL, this.onButtonUp, this, false);
        this.node.off(cc.Node.EventType.MOUSE_UP, this.onButtonUp, this, false);
        this.node.off(cc.Node.EventType.MOUSE_LEAVE, this.onButtonUp, this, false);
        return super.destroy();
    }

}
