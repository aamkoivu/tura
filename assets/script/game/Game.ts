import { Unique } from './Unique';
import { PlayerNode } from '../Player';
import { Levels, Level, BlockProp, WallProp } from '../Levels';
import { Block } from './Block';
import { AchievementScore, AchievementClass, AchievementBlocks, AchievementBalls, AchievementBonus, Achievement, AchievementData } from '../Player';

const {ccclass, property} = cc._decorator;

@ccclass
export default class Game extends cc.Component {

    @property(cc.Canvas)
    canvas: cc.Canvas = null;

    @property(cc.Node)
    block: cc.Prefab = null;

    @property(cc.Node)
    bonus: cc.Prefab = null;

    @property(cc.Node)
    ball: cc.Prefab = null;

    @property(cc.Component)
    paddle: cc.Component = null

    @property(cc.Label)
    labelScore: cc.Label = null;

    @property(cc.Label)
    labelLives: cc.Label = null;

    @property(cc.Button)
    left: cc.Button = null;

    @property(cc.Button)
    right: cc.Button = null;

    @property(cc.Node)
    particleBlockDestroy: cc.Prefab = null;

    @property(cc.Node)
    wallHit: cc.Prefab = null;

    @property(cc.Label)
    startLabel: cc.Label = null;

    @property(cc.Sprite)
    multiplier: cc.Sprite = null;

    @property(cc.Sprite)
    playground: cc.Sprite = null;

    @property(cc.Node)
    achievement: cc.Prefab = null;

    bonusSpeed = 100;

    private balls: cc.Node[] = [];
    private bonuses: cc.Node[] = [];

    private score = 0;
    private scoreMultiplier = 1;
    private lives = 0;

    private paddleBody: cc.RigidBody = null;
    private paddleCollision: cc.PhysicsPolygonCollider = null;

    private player: PlayerNode = null;
    private startTime: number = -1;
    private duration: number = 0;
    
    private level: Level = null;
    private levels = Levels;

    private effects = true;

    private controls: {dir: boolean, time: number}[] = [];
    private direction = false;
    private buttonSize = 250;

    private achievementScore: AchievementScore = null;
    private achievementClass: AchievementClass = null;
    private achievementBlocks: AchievementBlocks = null;
    private achievementBalls: AchievementBalls = null;
    private achievementBonus: AchievementBonus[] = null;
    private achievementOther: Achievement[] = null;
    private achievementData: AchievementData = null;

    onLoad () {
        cc.director.getPhysicsManager().enabled = true;
        cc.director.getPhysicsManager().gravity = cc.v2(0, 0);
        this.player = cc.director.getScene().getChildByName('Player').getComponent('Player');
        this.effects = this.player.player.data.effects;

        this.direction = this.player.player.data.direction;
        
        if (this.direction) {
            this.left.normalSprite = this.player.sprites.atlas.getSpriteFrame('button_ccw');
            this.left.pressedSprite = this.player.sprites.atlas.getSpriteFrame('button_ccw_pressed');
            this.left.hoverSprite = this.player.sprites.atlas.getSpriteFrame('button_ccw_hover');
            this.right.normalSprite = this.player.sprites.atlas.getSpriteFrame('button_cw');
            this.right.pressedSprite = this.player.sprites.atlas.getSpriteFrame('button_cw_pressed');
            this.right.hoverSprite = this.player.sprites.atlas.getSpriteFrame('button_cw_hover');
        } else {
            this.right.normalSprite = this.player.sprites.atlas.getSpriteFrame('button_ccw');
            this.right.pressedSprite = this.player.sprites.atlas.getSpriteFrame('button_ccw_pressed');
            this.right.hoverSprite = this.player.sprites.atlas.getSpriteFrame('button_ccw_hover');
            this.left.normalSprite = this.player.sprites.atlas.getSpriteFrame('button_cw');
            this.left.pressedSprite = this.player.sprites.atlas.getSpriteFrame('button_cw_pressed');
            this.left.hoverSprite = this.player.sprites.atlas.getSpriteFrame('button_cw_hover');
        }

        cc.director.getScene().getChildByName('layoutScore').getComponent(cc.Sprite).spriteFrame = this.player.sprites.atlas.getSpriteFrame('score_background');
        cc.director.getScene().getChildByName('layoutLives').getComponent(cc.Sprite).spriteFrame = this.player.sprites.atlas.getSpriteFrame('score_background');
        this.playground.spriteFrame = this.player.sprites.atlas.getSpriteFrame('playground_ss');
        cc.director.preloadScene('Scores');
    }

    start () {
        this.paddleBody = this.paddle.getComponent(cc.RigidBody);
        this.paddleCollision = this.paddle.getComponent(cc.PhysicsPolygonCollider);

        cc.systemEvent.on(cc.SystemEvent.EventType.KEY_DOWN, this.onKeyDown, this);
        cc.systemEvent.on(cc.SystemEvent.EventType.KEY_UP, this.onKeyUp, this);
        cc.systemEvent.on('ballDestroy', this.onBallDestroy, this);
        cc.systemEvent.on('bonus', this.onBonus, this);
        cc.systemEvent.on('bonusDestroy', this.onBonusDestroy, this);
        cc.systemEvent.on('blockDestroy', this.onBlockDestroy, this);
        cc.systemEvent.on('blockHit', this.onBlockHit, this);
        cc.systemEvent.on('paddleHit', this.onPaddleHit, this);
        cc.systemEvent.on('score', this.onScore, this);
        cc.systemEvent.on('pause', this.onPause, this);
        cc.systemEvent.on('extra', this.onExtra, this);
        cc.systemEvent.on('buttonDown', this.onButtonDown, this);
        cc.systemEvent.on('buttonUp', this.onButtonUp, this);
        cc.systemEvent.on('wallHit', this.onWallHit, this);

        cc.systemEvent.on('levelSpeedUpdate', this.onSpeedUpdate, this);
        cc.systemEvent.on('levelWallAdd', this.onLevelWallAdd, this);

        const self = this;
        cc.game.on(cc.game.EVENT_HIDE, () => self.onPause(false), this);
        cc.game.on(cc.game.EVENT_SHOW, () => self.onPause(false), this);

        this.node.on(cc.Node.EventType.TOUCH_START, this.onTouchStart, this);
        this.node.on(cc.Node.EventType.TOUCH_END, this.onTouchEnd, this);

        this.initAchievements();
        
        if (this.player.playMode === 0) { // debug
            //cc.director.getPhysicsManager().debugDrawFlags = 1;
            this.player.currentLevel = 9999;
            this.createLevel(9999);
        }

        if (this.player.playMode === 1) { // arcade
            this.player.currentLevel = 0;
            this.createLevel(0);
        }

        if (this.player.playMode === 2) { // levels
            this.createLevel(this.player.currentLevel);
        }
    }

    onDestroy() {
        cc.systemEvent.off(cc.SystemEvent.EventType.KEY_UP, this.onKeyUp, this);
        cc.systemEvent.off(cc.SystemEvent.EventType.KEY_DOWN, this.onKeyDown, this);
        cc.systemEvent.off('ballDestroy', this.onBallDestroy, this);
        cc.systemEvent.off('bonus', this.onBonus, this);
        cc.systemEvent.off('bonusDestroy', this.onBonusDestroy, this);
        cc.systemEvent.off('blockDestroy', this.onBlockDestroy, this);
        cc.systemEvent.off('blockHit', this.onBlockHit, this);
        cc.systemEvent.off('paddleHit', this.onPaddleHit, this);
        cc.systemEvent.off('score', this.onScore, this);
        cc.systemEvent.off('pause', this.onPause, this);
        cc.systemEvent.off('extra', this.onExtra, this);
        cc.systemEvent.off('buttonDown', this.onButtonDown, this);
        cc.systemEvent.off('buttonUp', this.onButtonUp, this);
        cc.systemEvent.off('wallHit', this.onWallHit, this);

        cc.systemEvent.off('levelSpeedUpdate', this.onSpeedUpdate, this);
        cc.systemEvent.off('levelWallAdd', this.onLevelWallAdd, this);

        cc.game.off(cc.game.EVENT_HIDE);
        cc.game.off(cc.game.EVENT_SHOW);
    }

    initAchievements() {
        this.achievementData = this.player.player.data.achievementData;
        const achievements = this.player.player.data.achievements;
        this.achievementScore = this.player.achievements.getNextScore(achievements);
        this.achievementClass = this.player.achievements.getNextClass(achievements);
        this.achievementBlocks = this.player.achievements.getNextBlocks(achievements);
        this.achievementBalls = this.player.achievements.getNextBalls(achievements);
        this.achievementBonus = this.player.achievements.getNextBonuses(achievements);
        this.achievementOther = this.player.achievements.getNextOther(achievements);
    }

    showAchievement(id: number) {
        const achievement = this.player.achievements.get(id);
        const al = cc.instantiate(this.achievement);
        cc.director.getScene().addChild(al);
        al.getChildByName('icon').getComponent(cc.Sprite).spriteFrame = this.player.sprites.atlas.getSpriteFrame(achievement.sprite);
        al.getChildByName('name').getComponent(cc.Label).string = achievement.name;
        al.runAction(cc.sequence(cc.moveBy(1, cc.v2(0, -101)), cc.delayTime(8), cc.moveBy(1, cc.v2(0, 101))));
        al.getComponent(cc.Layout).scheduleOnce(() => al.destroy(), 10);
cc.log('Achievement: ' + achievement.name);
        if (!this.player.player.data.achievements) {
            this.player.player.data.achievements = [];
        }
        this.player.saveAchievement(id);
        this.initAchievements();
    }

    onBallDestroy(ball: cc.Component, unique: Unique) {
        this.balls.splice(this.balls.findIndex(b => b.getComponent('Ball').unique.id === unique.id), 1);
        ball.destroy();
        if (this.balls.length === 0) {
            if (this.lives <= 1) {
                this.endLevel(this.level.completed);
            } else {
                this.addBall();
                this.setLivesNumber(this.lives -1);
                this.setScoreMultiplier(1);
            }
        }
    }

    onBlockDestroy(block: cc.Component, unique: Unique) {
        if (this.level.blocks.length === 0) {
            return;
        }

        this.player.lastLevel.hits++;
        
        this.achievementBlockCheck();

        if (this.level.blocks.length === 1) {
            this.level.blocks = [];
            this.endLevel(true);
            return;
        }

        block.node.runAction(cc.fadeOut(0.3));

        if (this.effects) {
            const particle = cc.instantiate(this.particleBlockDestroy);
            particle.setParent(this.canvas.node);
            particle.position = block.node.position;
            particle.getComponent(cc.ParticleSystem).resetSystem();
            particle.getComponent(cc.Component).scheduleOnce(() => particle.destroy(), 2);
        }

        const index = this.level.blocks.findIndex(item => item.id === unique.id);
        const item = this.level.blocks[index];
        this.level.blocks.splice(index, 1);

        cc.systemEvent.emit('levelBlockDestroy', unique.id);

        if (item.bonus > 0 && item.bonus < 16) {
            const bonus = cc.instantiate(this.bonus);
            bonus.getComponent(cc.RigidBody).linearVelocity = cc.v2(Math.random() - 0.5, Math.random() - 0.5).normalizeSelf().scaleSelf(cc.v2(this.bonusSpeed, this.bonusSpeed));
            bonus.setParent(this.canvas.node);
            bonus.position = block.node.position;
            bonus.zIndex = 1;
            this.bonuses.push(bonus);

            const sprite = bonus.getComponent(cc.Sprite);
            bonus.getComponent('Bonus').type = item.bonus;

            switch (item.bonus) {
                case 1: // 1x score
                    sprite.spriteFrame = this.player.sprites.atlas.getSpriteFrame('score1x');
                    break;
                case 2: // 2x score
                    sprite.spriteFrame = this.player.sprites.atlas.getSpriteFrame('score2x');
                    break;
                case 3: // 3x score
                    sprite.spriteFrame = this.player.sprites.atlas.getSpriteFrame('score3x');
                    break;
                case 4: // 4x score
                    sprite.spriteFrame = this.player.sprites.atlas.getSpriteFrame('score4x');
                    break;
                case 5: // new ball
                    sprite.spriteFrame = this.player.sprites.atlas.getSpriteFrame('extraball');
                    break;
                case 6: // ball of fire
                    sprite.spriteFrame = this.player.sprites.atlas.getSpriteFrame('fireball');
                    break;
                case 7: // ball hitRatio minus
                    sprite.spriteFrame = this.player.sprites.atlas.getSpriteFrame('ballminus');
                    break;
                case 8: // ball hitRatio plus
                    sprite.spriteFrame = this.player.sprites.atlas.getSpriteFrame('ballplus');
                    break;
                case 9: // lives plus one
                    sprite.spriteFrame = this.player.sprites.atlas.getSpriteFrame('plus');
                    break;
                case 10: // paddle size plus
                    sprite.spriteFrame = this.player.sprites.atlas.getSpriteFrame('grow');
                    break;
                case 11: // paddle size minus
                    sprite.spriteFrame = this.player.sprites.atlas.getSpriteFrame('shrink');
                    break;
                case 12: // ball speed plus
                    sprite.spriteFrame = this.player.sprites.atlas.getSpriteFrame('fast');
                    break;
                case 13: // ball speed minus
                    sprite.spriteFrame = this.player.sprites.atlas.getSpriteFrame('slow');
                    break;
                case 14: // ball size plus
                    sprite.spriteFrame = this.player.sprites.atlas.getSpriteFrame('sizeplus');
                    break;
                case 15: // ball size minus
                    sprite.spriteFrame = this.player.sprites.atlas.getSpriteFrame('sizeminus');
                    break;
            }
        }
        
        block.getComponent(cc.Component).scheduleOnce(() => block.node.destroy(), 0.3);

    }

    onBonus(unique: Unique, type: number) {
        if (unique !== undefined && unique !== null) {
            const index = this.bonuses.findIndex(b => b.getComponent('Bonus').unique.id === unique.id);
            const bonus = this.bonuses[index];
            this.bonuses.splice(index, 1);
            bonus.runAction(cc.fadeOut(0.4));
            bonus.getComponent(cc.Component).scheduleOnce(() => bonus.destroy);

            if (this.effects) {
                const particle = cc.instantiate(this.particleBlockDestroy);
                particle.position = bonus.position;
                this.canvas.node.addChild(particle);
                particle.getComponent(cc.ParticleSystem).resetSystem();
                particle.getComponent(cc.Component).scheduleOnce(() => particle.destroy(), 2);
            
            }
            const hit = cc.instantiate(this.wallHit);
            hit.getComponent(cc.Sprite).spriteFrame = this.player.sprites.atlas.getSpriteFrame('bonusHit');
            this.canvas.node.addChild(hit);
            hit.position = bonus.position;
            hit.scale = 0;
            hit.runAction(cc.spawn(cc.rotateBy(1, 480), cc.sequence(cc.scaleTo(0.5, 1), cc.spawn(cc.fadeOut(0.5), cc.scaleTo(0.5, 0)))));
            hit.getComponent(cc.Component).scheduleOnce(() => hit.destroy(), 2);
        
        }
        
        this.achievementBonusesCheck(type);

        const self = this;
        switch (type) {
            case 1: // 1x score
                this.setScoreMultiplier(1);
                break;
            case 2: // 2x score
                this.setScoreMultiplier(2);
                break;
            case 3: // 3x score
                this.setScoreMultiplier(3);
                break;
            case 4: // 4x score
                this.setScoreMultiplier(4);
                break;
            case 5: // new ball
                this.addBall();
                break;
            case 6: // ball of fire
                cc.systemEvent.emit('ballBonus', 0);
                break;
            case 7: // ball hitRatio minus
                cc.systemEvent.emit('ballBonus', 2);
                break;
            case 8: // ball hitRatio plus
                cc.systemEvent.emit('ballBonus', 1);
                break;
            case 9: // lives plus one
                this.lives++;
                this.labelLives.string = '' + this.lives;
                break;
            case 10: // paddle size plus
                cc.systemEvent.emit('paddleSize', 0.5);
                this.scheduleOnce(() => self.achievementOtherCheck(), 1);
                break;
            case 11: // paddle size minus
                cc.systemEvent.emit('paddleSize', -0.5);
                break;
            case 12: // ball speed plus
                cc.systemEvent.emit('ballBonus', 3);
                break;
            case 13: // ball speed minus
                cc.systemEvent.emit('ballBonus', 4);
                break;
            case 14: // ball size plus
                cc.systemEvent.emit('ballBonus', 5);
                this.scheduleOnce(() => self.achievementOtherCheck(), 1);
                break;
            case 15: // ball size minus
                cc.systemEvent.emit('ballBonus', 6);
        }
        this.player.lastLevel.bonuses++;
    }

    onBonusDestroy(bonus: cc.Component, unique: Unique) {
        const index = this.bonuses.findIndex(b => b.getComponent('Bonus').unique.id === unique.id);
        this.bonuses.splice(index, 1);

        bonus.node.runAction(cc.fadeOut(1));
        bonus.scheduleOnce(() => bonus.node.destroy(), 1);
    }

    onWallHit(point: cc.Vec2) {
        const hit = cc.instantiate(this.wallHit);
        cc.director.getScene().addChild(hit);
        hit.position = point;
        hit.getComponent(cc.Sprite).spriteFrame = this.player.sprites.atlas.getSpriteFrame('wallHit');

        const hitAction = cc.sequence(
            cc.spawn(cc.fadeTo(0.5, 0.5), cc.scaleTo(0.5, 1.0)),
            cc.spawn(cc.fadeOut(0.5), cc.scaleTo(0.5, 0.1)));
            
        hit.runAction(hitAction);
        hit.getComponent(cc.Sprite).scheduleOnce(() => hit.destroy(), 1);
    }

    onPaddleHit(point: cc.Vec2) {
        const hit = cc.instantiate(this.wallHit);
        cc.director.getScene().addChild(hit);
        hit.position = point;
        hit.getComponent(cc.Sprite).spriteFrame = this.player.sprites.atlas.getSpriteFrame('wallHit');

        const hitAction = cc.spawn(cc.rotateBy(1, 720), cc.sequence(
            cc.spawn(cc.fadeTo(0.5, 0.5), cc.scaleTo(0.5, 1.0)),
            cc.spawn(cc.fadeOut(0.5), cc.scaleTo(0.5, 0.1))));
        hit.runAction(hitAction);
        hit.getComponent(cc.Sprite).scheduleOnce(() => hit.destroy(), 1);
    }

    onBlockHit(point: cc.Vec2, addHit: boolean) {
        if (addHit) {
            this.player.lastLevel.hits++;
        }
        if (!point) {
            return;
        }
        const hit = cc.instantiate(this.wallHit);
        cc.director.getScene().addChild(hit);
        hit.position = point;
        hit.getComponent(cc.Sprite).spriteFrame = this.player.sprites.atlas.getSpriteFrame('wallHit');

        const hitAction = cc.sequence(
            cc.spawn(cc.fadeTo(0.5, 0.5), cc.scaleTo(0.5, 1.0)),
            cc.spawn(cc.fadeOut(0.5), cc.scaleTo(0.5, 0.1)));
            
        hit.runAction(hitAction);
        hit.getComponent(cc.Sprite).scheduleOnce(() => hit.destroy(), 1);
    }

    onScore(score: number) {
        this.score += score * this.scoreMultiplier;
        this.labelScore.string = '' + this.score;
        this.achievementScoreCheck(score * this.scoreMultiplier);
        this.achievementClassCheck();
    }

    onExtra(extra: cc.Component, type: number, unique: Unique) {}

    onPause(resume?: boolean) {
        if (resume !== undefined) {
            if (resume && cc.director.isPaused()) {
                this.startTime = Date.now();
                cc.director.resume();
                this.startLabel.node.active = false;
            } else {
                if (!cc.director.isPaused()) {
                    this.duration += Date.now() - this.startTime;
                }
                this.startLabel.node.active = true;
                const self = this;
                this.canvas.node.once(cc.Node.EventType.TOUCH_END, () => self.onPause(true), this);
                cc.director.pause();
            }
        } else {
            if (cc.director.isPaused()) {
                this.endLevel(false);
            } else {
                this.onPause(false);
            }
        }
    }

    onKeyDown(event: any) {
        switch(event.keyCode) {
            case cc.macro.KEY.a:
            case cc.macro.KEY.left:
                    this.controls.push({dir: false, time: Date.now()});
                break;
            case cc.macro.KEY.d:
            case cc.macro.KEY.right:
                    this.controls.push({dir: true, time: Date.now()});
                break;
            case cc.macro.KEY.escape:
            case cc.macro.KEY.back:
            case cc.macro.KEY.backspace:
                cc.systemEvent.emit('pause');
                break;
            case cc.macro.KEY['+']:
                this.onBonus(null, 14);
                break;
            case cc.macro.KEY['-']:
                this.onBonus(null, 15);
                break;
            case cc.macro.KEY['.']:
                this.onBonus(null, 10);
                break;
            case cc.macro.KEY[',']:
                this.onBonus(null, 11);
                break;
            case cc.macro.KEY.space:
                this.addBall();
                break;
        }
    }

    onKeyUp(event: any) {
        this.controls = [];
    }

    onButtonDown(direction: boolean) {
        this.controls.push({ dir: direction, time: Date.now() });
    }

    onButtonUp(dir: boolean) {
        this.controls.splice(this.controls.findIndex(c => c.dir === dir), 1);
    }

    onTouchStart(event: any) {
        const location = event.touch.getStartLocation();
        const w = cc.winSize.width;

        if (location.x > 0 && location.x < this.buttonSize && location.y > 0 && location.y < this.buttonSize) {
            this.controls.push({ dir: false, time: Date.now() });
        }
        if (location.x > w - this.buttonSize && location.x < w && location.y > 0 && location.y < this.buttonSize) {
            this.controls.push({ dir: true, time: Date.now() });
        }
    }

    onTouchEnd(event: any) {
        const location = event.touch.getStartLocation();
        const w = cc.winSize.width;

        if (location.x > 0 && location.x < this.buttonSize && location.y > 0 && location.y < this.buttonSize) {
            this.controls.splice(this.controls.findIndex(c => !c.dir), 1);
        }
        if (location.x > w - this.buttonSize && location.x < w && location.y > 0 && location.y < this.buttonSize) {
            this.controls.splice(this.controls.findIndex(c => c.dir), 1);
        }
    }

    onHide() {
        this.onPause(false);
    }

    onShow() {
        this.onPause(false);
    }

    onSpeedUpdate(speed: number) {
        this.balls.forEach(ball => ball.getComponent('Ball').speed = speed);
    }

    onLevelWallAdd(wallProp: WallProp) {
        this.level.walls.push(wallProp.wall);
        this.canvas.node.addChild(wallProp.wall);
        wallProp.wall.position = cc.v2(wallProp.x, wallProp.y);
    }

    update(dt) {
        const body = this.paddleBody;
        const coll = this.paddleCollision;
        
        if (this.controls.length > 0) {
            const c = this.controls[this.controls.length - 1];
            let dir = 0;

            if (c.dir) {
                dir = 1;
            } else {
                dir = -1;
            }
            if (!this.direction) {
                dir = -1 * dir;
            }
    
            if (dir === -1) {
                if (body.angularVelocity > 0) {
                    body.applyAngularImpulse(body.angularVelocity * Math.pow(coll.density, 0.5) * 500 * dt + 2000 * dt, true);
                } else {
                    body.applyAngularImpulse(2500 * dt, true);
                }
            } else if (dir === 1) {
                if (body.angularVelocity < 0) {
                    body.applyAngularImpulse(body.angularVelocity * Math.pow(coll.density, 0.5) * 500 * dt - 2000 * dt, true);
                } else {
                    body.applyAngularImpulse(-2500 * dt, true);
                }
            }
        }

        const bp = this.level.update(dt);
        if (bp) {
            const b  = this.createBlock(bp);
            this.level.blocks.push({ node: b, bonus: bp.bonus, id: b.getComponent('Block').unique.id });
            b.opacity = 0;
            this.canvas.node.addChild(b);
            b.runAction(cc.fadeIn(0.2));
            cc.systemEvent.emit('levelBlockAdd', b.getComponent('Block'));
            this.player.lastLevel.blocks++;
        }

        this.level.extras.forEach(extra => extra.update(this.balls));
    }

    addBall() {
        const ball = cc.instantiate(this.ball);
        ball.getComponent(cc.Sprite).spriteFrame = this.player.sprites.atlas.getSpriteFrame('ball');
        ball.scale = this.level.ballSize;
        ball.setParent(this.canvas.node);
        ball.position = cc.v2(0, -250);
        const rb = ball.getComponent(cc.RigidBody);
        rb.linearVelocity = cc.v2(0, 1);
        ball.zIndex = 2;
        const b = ball.getComponent('Ball');
        b.speed = this.level.ballSpeed;
        b.hitRatio = 1;
        this.balls.push(ball);
        b.live = true;

        this.achievementBallCheck();
    }

    setScoreMultiplier(multiplier: number) {
        this.scoreMultiplier = multiplier;
        this.multiplier.spriteFrame = this.player.sprites.atlas.getSpriteFrame('score' + multiplier + 'x');
    }

    setLivesNumber(lives: number) {
        this.lives = lives;
        this.labelLives.string = '' + lives;
    }

    clearLevel() {
        this.balls.forEach(ball => ball.destroy());
        this.balls = [];
        this.bonuses.forEach(bonus => bonus.destroy());
        this.bonuses = [];

        this.score = 0;
        this.lives = 3;
        this.scoreMultiplier = 1;

        this.labelScore.string = '' + this.score;
        this.labelLives.string = '' + this.lives;

        cc.systemEvent.emit('paddleSize', 0);
    }

    initLevel() {
        this.startLabel.node.active = true;
        this.startLabel.node.zIndex = 10;
        cc.director.pause();
        const self = this;
        this.canvas.node.once(cc.Node.EventType.TOUCH_START, () => self.onPause(true), this);
        this.canvas.node.once(cc.Node.EventType.MOUSE_DOWN, () => self.onPause(true), this);
        const l = this.player.lastLevel
        l.blocks = this.level.blocks.length;
        l.bonuses = 0;
        l.completed = this.level.completed;
        l.hitRatio = 0;
        l.hits = 0;
        l.score = 0;
        l.time = 0;
        this.setScoreMultiplier(1);
    }

    endLevel(completed: boolean) {
        const ll = this.player.lastLevel;

        if (this.player.playMode === 0) {
            ll.level = 'Debug';
        }
        if (this.player.playMode === 1) {
            ll.level = 'Arcade';
        }
        if (this.player.playMode === 2) {
            ll.level = '' + this.player.currentLevel;
        }
        
        ll.levelId = this.player.currentLevel;

        if (ll.hits > 0) {
            ll.hitRatio = ll.blocks / ll.hits;
        } else {
            ll.hitRatio = 0;
        }

        ll.score = this.score;
        
        this.duration += Date.now() - this.startTime;
        if (completed) {
            ll.time = this.duration / 1000;
        } else {
            ll.time = 0;
        }
        ll.completed = completed;

        if (cc.director.isPaused()) {
            cc.director.resume();
        }

        this.level.clear();

        cc.director.loadScene('Scores');
    }

    createArcade() {

    }

    createLevel(number?: number) {
        this.clearLevel();

        const level = this.level = this.levels.find(level => level.id === (number ? number : this.player.currentLevel));

        this.addBall();

        level.init();

        this.balls.forEach(ball => {
            const b = ball.getComponent('Ball');
            b.speed = level.ballSpeed
            b.bonusSpeed = 0;
        });

        level.blockProps.forEach(bp => {
            const b = this.createBlock(bp);
            level.blocks.push({ node: b, bonus: bp.bonus, id: b.getComponent('Block').unique.id });
            this.canvas.node.addChild(b);
            cc.systemEvent.emit('levelBlockAdd', b.getComponent('Block'));
        });

        level.wallProps.forEach(wp => {
            level.walls.push(wp.wall);
            this.canvas.node.addChild(wp.wall);
            wp.wall.position = cc.v2(wp.x, wp.y);
        });

        level.extraProps.forEach(extra => {
            level.extras.push(extra);
            this.canvas.node.addChild(extra.extra);
            extra.extra.position = cc.v2(extra.x, extra.y);
        });

        this.setLivesNumber(level.lives);

        cc.systemEvent.emit('paddleSize', level.paddleSize);

        this.initLevel();
    }

    private createBlock(bp: BlockProp): cc.Node {
        const b = cc.instantiate(this.block);
        b.position = cc.v2(bp.x, bp.y);
        const bs: Block = b.getComponent('Block');
        bs.hits = bp.hits;
        bs.spriteName = bp.sprite;
        bs.spriteAtlas = this.player.sprites.block;
        b.width = bp.w;
        b.height = bp.h;
        const bc = b.getComponent(cc.PhysicsBoxCollider);
        bc.size = new cc.Size(bp.w, bp.h);
        bc.density = bp.density;
        b.angle = bp.angle;
        b.getComponent(cc.Sprite).spriteFrame = this.player.sprites.block.getSpriteFrame(bp.sprite);
        return b;
    }

    private achievementBlockCheck() {
        this.achievementData.blocks++;
        if (this.achievementBlocks && this.achievementData.blocks >= this.achievementBlocks.blocks) {
            this.showAchievement(this.achievementBlocks.id);
        }
    }

    private achievementBallCheck() {
        this.achievementData.balls++;
        if (this.achievementBalls && this.achievementData.balls >= this.achievementBalls.balls) {
            this.showAchievement(this.achievementBalls.id);
        }
    }

    private achievementScoreCheck(add: number) {
        this.achievementData.points += add;
        if (this.achievementScore && this.achievementData.points >= this.achievementScore.score) {
            this.showAchievement(this.achievementScore.id);
        }
    }

    private achievementBonusesCheck(bonus: number) {
        const adb = this.achievementData.bonuses.find(b => b.type === bonus);
        adb.count++;
        const ab = this.achievementBonus.find(b => b.bonus === bonus);
        if (ab && adb.count >= ab.count) {
            this.showAchievement(ab.id);
        }
    }

    private achievementClassCheck() {
        if (this.achievementClass === null) {
            return;
        }
        const ad = this.achievementData;
        if (ad.points >= this.achievementClass.score && ad.points / ad.balls >= this.achievementClass.scoreRatio) {
            this.showAchievement(this.achievementClass.id);
        }
    }

    private achievementOtherCheck() {
        if (this.achievementOther.find(a => a.id === 39)) {
            this.balls.forEach(b => {
                if (b.scale >= 2.25) {
                    this.showAchievement(39);
                }
            });
        }
        if (this.achievementOther.find(a => a.id === 40)) {
            if (this.paddle.getComponent('Paddle').length === 2) {
                this.showAchievement(40);
            }
        }
    }
}
