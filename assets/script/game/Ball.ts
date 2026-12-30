import { Unique } from './Unique';
import { PlayerNode } from '../Player';

const {ccclass, property} = cc._decorator;

@ccclass
export class Ball extends cc.Component {

    @property(cc.Node)
    particleFireball: cc.Prefab = null;

    @property
    set speed(speed: number) {
        this._speed = speed;
        this.speedVector = cc.v2(speed + this.bonusSpeed, speed + this.bonusSpeed);
    }
    get speed(): number {
        return this._speed;
    }
    private _speed = 150;

    set bonusSpeed(bonusSpeed: number) {
        this._bonusSpeed = bonusSpeed;
        this.speedVector = cc.v2(this.speed + bonusSpeed, this.speed + bonusSpeed);
    }
    get bonusSpeed(): number {
        return this._bonusSpeed;
    }
    private _bonusSpeed = 0;

    private speedVector = cc.v2(150, 150);

    set size(size: number) {
        this._size = size;
        const pcc = this.getComponent(cc.PhysicsCircleCollider);
        pcc.radius = size;
        this.node.height = 2 * size;
        this.node.width = 2 * size;
        pcc.density = this.baseDensity / (Math.PI * Math.pow(this.node.scale * 1.25, 2))
    }
    get size(): number {
        return this._size;
    }
    private _size = 20;

    unique = new Unique();
    destroyed = false;

    hitRatio = 1;
    baseDensity = 0.0001;

    live = false;

    player: PlayerNode = null;

    onLoad() {
        this.player = cc.director.getScene().getChildByName('Player').getComponent('Player');
        this.size = 10;
        cc.systemEvent.on('ballBonus', this.onBallBonus, this);
        this.getComponent(cc.PhysicsCircleCollider).tag = this.hitRatio;
        cc.director.getPhysicsManager().on('before-step', this.onBallSpeed, this);
    }

    destroy() {
        cc.systemEvent.off('ballBonus', this.onBallBonus, this);
        cc.director.getPhysicsManager().off('before-step', this.onBallSpeed, this);
        return super.destroy();
    }
    
    onBeginContact(contact: cc.PhysicsContact, selfCollider: cc.PhysicsCollider, otherCollider: cc.PhysicsCollider) {
        if (!this.destroyed) {
            if (otherCollider.node.name === 'persistentWall') {
                cc.systemEvent.emit('wallHit', contact.getWorldManifold().points[0]);
            }
            if (otherCollider.node.name === 'paddle') {
                cc.systemEvent.emit('paddleHit', contact.getWorldManifold().points[0]);
            }
        }
    }

    onEndContact(contact: cc.PhysicsContact, selfCollider: cc.PhysicsCollider, otherCollider: cc.PhysicsCollider) {
        if (!this.destroyed && otherCollider.node.name.substring(0, 4) === 'wall') {
            cc.systemEvent.emit('ballDestroy', this, this.unique);
            this.destroyed = true;
        }
    }

    onBallSpeed() {
        let v = new cc.Vec2();
        const rb = this.getComponent(cc.RigidBody);
        rb.getLinearVelocityFromWorldPoint(rb.getWorldCenter(), v);
        rb.linearVelocity = v.normalizeSelf().scaleSelf(this.speedVector);
    }

    onBallBonus(bonus: number) {
        if (bonus === 0) {
            this.hitRatio = -5;

            let fireball = this.node.getChildByName('fireball');
            if (!fireball && this.player.player.data.effects) {
                fireball = cc.instantiate(this.particleFireball);
                fireball.setParent(this.node);
                fireball.getComponent(cc.ParticleSystem).resetSystem();
                fireball.name = 'fireball';
            }
        }
        if (bonus === 1) {
            if (this.hitRatio < 0) {
                this.hitRatio = 2;
            } else {
                this.hitRatio++;
            }
            this.killFire();
        }
        if (bonus === 2) {
            if (this.hitRatio > 1) {
                this.hitRatio--;
            } else {
                this.hitRatio = 1;
            }
            this.killFire();
        }
        if (bonus === 3) {
            this.bonusSpeed += 50;
            if (this.bonusSpeed > 150) {
                this.bonusSpeed = 150;
            }
        }
        if (bonus === 4) {
            this.bonusSpeed -= 50;
            const s = this.speed + this.bonusSpeed;
            if (s < 100) {
                this.bonusSpeed += 100 - s;
            }
        }
        if (bonus === 5) {
            if (this.node.scale < 2) {
                this.node.runAction(cc.scaleBy(0.5, 1.5));
                this.getComponent(cc.PhysicsCircleCollider).density = this.node.scale * this.baseDensity / (Math.PI * Math.pow(this.node.scale * 1.5, 2));
            } else {
                if (this.node.scale < 2.25) {
                    this.node.runAction(cc.scaleTo(0.5, 2.25));
                    this.getComponent(cc.PhysicsCircleCollider).density = this.node.scale * this.baseDensity / (Math.PI * Math.pow(this.node.scale * 1.25, 2));
                } else {
                    this.node.runAction(cc.sequence(cc.scaleBy(0.2, 1.1), cc.scaleBy(0.2, 0.75), cc.scaleTo(0.2, 2.25)));
                }
            }
        }
        if (bonus === 6) {
            if (this.node.scale > 0.5) {
                this.node.runAction(cc.scaleBy(0.5, 0.75));
                this.getComponent(cc.PhysicsCircleCollider).density = this.node.scale * this.baseDensity / (Math.PI * Math.pow(this.node.scale * 0.75, 2));
            }
        }
        if (this.hitRatio < 0) {
            this.getComponent(cc.Sprite).spriteFrame = this.player.sprites.atlas.getSpriteFrame('ball5');
        }
        if (this.hitRatio === 1) {
            this.getComponent(cc.Sprite).spriteFrame = this.player.sprites.atlas.getSpriteFrame('ball');
        }
        if (this.hitRatio === 2) {
            this.getComponent(cc.Sprite).spriteFrame = this.player.sprites.atlas.getSpriteFrame('ball2');
        }
        if (this.hitRatio === 3) {
            this.getComponent(cc.Sprite).spriteFrame = this.player.sprites.atlas.getSpriteFrame('ball3');
        }
        if (this.hitRatio >= 4) {
            this.getComponent(cc.Sprite).spriteFrame = this.player.sprites.atlas.getSpriteFrame('ball4');
        }
    }

    private killFire() {
        const fireball = this.node.getChildByName('fireball');
        if (fireball) {
            this.node.removeChild(fireball);
            fireball.destroy();
        };
    }
}
