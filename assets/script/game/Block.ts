import { Unique } from './Unique';
import { Ball } from './Ball';
import { PlayerNode } from '../Player';

const {ccclass, property} = cc._decorator;

@ccclass
export class Block extends cc.Component {
    
    currentHit = 0;
    hits = 1;
    destroyed = false;

    unique = new Unique();

    player: PlayerNode = null;

    spriteName: string;
    spriteAtlas: cc.SpriteAtlas;

    onBeginContact(contact: cc.PhysicsContact, selfCollider: cc.PhysicsCollider, otherCollider: cc.PhysicsCollider) {
        if (this.destroyed) {
            contact.disabled = true;
            return;
        }
        if (otherCollider.node.name === 'ball') {
            const ball: Ball = otherCollider.node.getComponent('Ball');
            if (!ball) { return; } // Strange, sometimes can happen though
            if (ball.hitRatio < 0 && ball.live) {
                this.currentHit += -ball.hitRatio;

                if (this.hits <= this.currentHit) {
                    cc.systemEvent.emit('score', (-ball.hitRatio + 10) * 2);
                    cc.systemEvent.emit('blockDestroy', this, this.unique);
                    cc.systemEvent.emit('blockHit', contact.getWorldManifold().points[0], false);
                    contact.disabled = true;
                    this.destroyed = true;
                } else {
                    cc.systemEvent.emit('score', -ball.hitRatio);
                    cc.systemEvent.emit('blockHit', contact.getWorldManifold().points[0], true);
                    this.updateSprite();
                }
            }
            if (ball.hitRatio > 0 && ball.live) {
                this.currentHit += ball.hitRatio;

                if (this.hits <= this.currentHit) {
                    this.destroyed = true;
                    cc.systemEvent.emit('score', 10 + (ball.hitRatio - 1) * 2);
                    cc.systemEvent.emit('blockDestroy', this, this.unique);
                    cc.systemEvent.emit('blockHit', contact.getWorldManifold().points[0], false);
                } else {
                    cc.systemEvent.emit('score', ball.hitRatio);
                    cc.systemEvent.emit('blockHit', contact.getWorldManifold().points[0], true);
                    this.updateSprite();
                }
            }
        }
        if (otherCollider.node.name.substring(0, 4) === 'wall') {
            cc.systemEvent.emit('blockDestroy', this, this.unique);
        }
    }

    onEndContact(contact: cc.PhysicsContact, selfCollider: cc.PhysicsCollider, otherCollider: cc.PhysicsCollider) {
    }

    private updateSprite() {
        if (this.spriteName === 'grey') {
            const number = Math.floor(6 * (this.currentHit / this.hits));
            const s = this.getComponent(cc.Sprite);
            s.spriteFrame = this.spriteAtlas.getSpriteFrame(number === 0 ? this.spriteName : this.spriteName + number);
        } else {
            const number = Math.floor(5 * (this.currentHit / this.hits));
            const s = this.getComponent(cc.Sprite);
            switch (number) {
                case 0:
                    s.spriteFrame = this.spriteAtlas.getSpriteFrame(this.spriteName);
                    break;
                case 1:
                case 2:
                case 3:
                case 4:
                    s.spriteFrame = this.spriteAtlas.getSpriteFrame(this.spriteName + number);
                    break;
            }
            if (number > 4) {  // it should never come to this
                s.spriteFrame = this.spriteAtlas.getSpriteFrame(this.spriteName + '4');
            }
        }
    }
}
