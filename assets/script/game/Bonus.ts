import { Unique } from './Unique';

const {ccclass, property} = cc._decorator;

@ccclass
export default class Bonus extends cc.Component {

    type = 1;
    consumed = false;

    unique = new Unique();

    onBeginContact(contact: cc.PhysicsContact, selfCollider: cc.PhysicsCollider, otherCollider: cc.PhysicsCollider) {
        if (!this.consumed && otherCollider.node.name === 'paddle') {
            this.consumed = true;
            cc.systemEvent.emit('bonus', this.unique, this.type);
        }
        if (!this.consumed && otherCollider.node.name.substring(0, 4) === 'wall') {
            cc.systemEvent.emit('bonusDestroy', this, this.unique);
            this.consumed = true;
        }
    }

    onEndContact(contact: cc.PhysicsContact, selfCollider: cc.PhysicsCollider, otherCollider: cc.PhysicsCollider) { }
}
