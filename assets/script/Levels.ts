import { PlayerNode } from './Player';
import { Block } from './game/block';
import { POINT_CONVERSION_COMPRESSED } from 'constants';

const {ccclass, property} = cc._decorator;

@ccclass
export default class LevelsComponent extends cc.Component {

    @property(cc.Layout)
    layoutLevels: cc.Layout = null;

    @property(cc.Node)
    levelPrefab: cc.Prefab = null;

    @property(cc.Node)
    content: cc.Node = null;

    @property(cc.Node)
    layout: cc.Node = null;

    @property(cc.Button)
    buttonMain: cc.Button = null;

    levels = Levels;

    player: PlayerNode = null;

    onLoad() {
        this.player = cc.director.getScene().getChildByName('Player').getComponent('Player');

        this.content.height = 40;

        const map: { id: number, y: number }[] = [];
        let index = 0;

        this.levels.forEach(level => {
            const layout = cc.instantiate(this.levelPrefab);
            layout.getComponent(cc.Sprite).spriteFrame = this.player.sprites.levels.getSpriteFrame('level_background');
            layout.active = true;
            const l = this.player.player.data.levels.find(l => l.level === level.id);
            if (l) {
                layout.getComponent('LevelItem').init({
                    id: level.id,
                    highscore: l.score,
                    name: level.name,
                    stars: level.getStars(l.score, l.completed)
                });
            } else {
                layout.getComponent('LevelItem').init({
                    id: level.id,
                    highscore: 0,
                    name: level.name,
                    stars: 0
                });
            }
            
            this.layoutLevels.node.addChild(layout);
            this.content.height = 40 + Math.floor(index / 2 + 1) * 270;
            map.push({ id: level.id, y: 300 + 20 + Math.floor(index / 2 - 1) * 270 + 270 * 0.5 });
            index++;
        });

        const ll = this.player.lastLevel;
        if (ll && ll.levelId !== undefined && ll.levelId !== null) {
            const m = map.find(m => m.id === ll.levelId);
            let y = 0;
            if (m) {
                y = m.y;
            }
            if (!y) {
                this.content.position = cc.v2(0, 0);
            } else {
                this.content.position = cc.v2(0, y);
            }
        }
        
        cc.director.preloadScene('Game');
        
        cc.systemEvent.on('selectedLevel', this.onGame, this);
        cc.systemEvent.on(cc.SystemEvent.EventType.KEY_UP, this.onKey, this);
    }

    start() {
        this.buttonMain.getComponent(cc.Sprite).spriteFrame = this.player.sprites.atlas.getSpriteFrame('menu');
        const anim = this.layout.getComponent(cc.Animation);
        anim.play('sidewaysIn');
    }

    onGame(level: number) {
        this.player.currentLevel = level;
        this.player.playMode = 2;
        this.layout.getComponent(cc.Animation).play('sidewaysOut');
        this.layoutLevels.scheduleOnce(() => cc.director.loadScene('Game'), 1);
        cc.systemEvent.off(cc.SystemEvent.EventType.KEY_UP, this.onKey, this);
    }

    onMainMenu() {
        this.layout.getComponent(cc.Animation).play('sidewaysOut');
        this.layoutLevels.scheduleOnce(() => cc.director.loadScene('Main'), 1);
        cc.systemEvent.off(cc.SystemEvent.EventType.KEY_UP, this.onKey, this);
    }

    onDestroy() {
        cc.systemEvent.off('selectedLevel', this.onGame, this);
    }

    onKey(event: any) {
        switch (event.keyCode) {
            case cc.macro.KEY.escape:
            case cc.macro.KEY.back:
            case cc.macro.KEY.backspace:
                this.onMainMenu();
        }
    }
}


export class BlockProp {
    sprite: string = 'blue';
    hits = 1;
    bonus  = -1;
    x = 0;
    y = 0;
    angle: number = 0;
    w = 40;
    h = 40;
    density = 100;
}

export class WallProp {
    wall: cc.Node;
    x = 0;
    y = 0;
    angle = 0;
}

export class ExtraProp {
    extra: cc.Node;
    x = 0;
    y = 0;
    angle = 0;

    update(balls: cc.Node[]): void { }
}

export abstract class Level {
    id: number;
    name: string;

    blockProps: BlockProp[] = [];
    wallProps: WallProp[] = [];
    extraProps: ExtraProp[] = [];
    blocks: { node: cc.Node, bonus: number, id: number }[] = [];
    walls: cc.Node[] = [];
    extras: ExtraProp[] = [];

    events: string[] = [];

    paddleSize = 0;
    ballSize = 1;
    ballSpeed = 150;
    lives = 3;
    radius = 260;
    completed = false;

    star1: number;
    star2: number;
    star3: number;

    abstract init(): void;

    clear() {
        this.blockProps = []
        this.blocks = [];
        this.wallProps = [];
        this.walls = [];
        this.extraProps = [];
        this.extras = [];

        this.events.forEach(event => {
            cc.systemEvent.off(event);
        });
    }

    createBlock(x: number, y: number, hits: number, bonus?: number, angle?: number, w?: number, h?: number, sprite?: string): BlockProp {
        const block = new BlockProp();
        
        if (sprite) {
            if (sprite === 'random') {
                const colors = ['blue', 'yellow', 'red', 'purple', 'green', 'grey']
                sprite = colors[(Math.floor(Math.random() * 6))];
            }
            block.sprite = sprite
        } else {
            block.sprite = 'blue';

            switch (hits) {
                case 2: block.sprite = 'yellow'; break;
                case 3: block.sprite = 'green'; break;
                case 4: block.sprite = 'red'; break;
                case 5: block.sprite = 'purple'; break;
                case 6: block.sprite = 'grey'; break;
            }
        }
        block.hits = hits;
        block.bonus = bonus !== undefined && bonus !== null ? bonus : -1;
        block.x = x;
        block.y = y;
        block.angle = angle !== undefined && angle !==null ? angle : 0;
        block.w = w !== undefined && w !== null ? w : 40;
        block.h = h !== undefined && h !== null ? h : 40;
        
        return block;
    }

    createWall(points: cc.Vec2[], x?: number, y?: number, angle?: number, color?: cc.Color, friction?: number): WallProp {
        const wall = new cc.Node();
        wall.name = 'persistentWall';
        const graphics = wall.addComponent(cc.Graphics);
        const rb = wall.addComponent(cc.RigidBody);
        rb.angularDamping = 64;
        rb.linearDamping = 64;
        const pc = wall.addComponent(cc.PhysicsPolygonCollider);
        pc.points = [];
        pc.restitution = 1;
        pc.density = 10000;
        pc.friction = friction ? friction : 0.4;
        
        graphics.clear();
        graphics.moveTo(points[0].x, points[0].y);
        graphics.fillColor = color ? color : new cc.Color(160, 160, 160);
        graphics.lineWidth = 0;
        
        points.forEach(point => {
            graphics.lineTo(point.x, point.y);
            pc.points.push(point);
        });
        graphics.fill();
        pc.apply();
        
        wall.position.x = x ? x : 0;
        wall.position.y = y ? y : 0;
        wall.angle = angle ? angle : 0;

        const wp = new WallProp();
        wp.wall = wall;
        wp.x = x ? x : 0;
        wp.y = y ? y : 0;
        wp.angle = angle ? angle : 0;

        return wp;
    }

    createCircleWall(r: number, x: number, y: number, color?: cc.Color, friction?: number): WallProp {
        const wall = new cc.Node();
        wall.name = 'persistentWall';
        const graphics = wall.addComponent(cc.Graphics);
        const rb = wall.addComponent(cc.RigidBody);
        rb.angularDamping = 64;
        rb.linearDamping = 64;
        const pc = wall.addComponent(cc.PhysicsCircleCollider);
        pc.radius = r;
        pc.restitution = 1;
        pc.density = 10000;
        pc.friction = friction !== undefined ? friction : 0.4;
        
        graphics.clear();
        graphics.fillColor = color ? color : new cc.Color(160, 160, 160);
        graphics.lineWidth = 0;
        graphics.circle(0, 0, r);
        graphics.fill();
        pc.apply();
        
        wall.position.x = x ? x : 0;
        wall.position.y = y ? y : 0;

        const wp = new WallProp();
        wp.wall = wall;
        wp.x = x ? x : 0;
        wp.y = y ? y : 0;

        return wp;
    }

    getStars(points: number, completed: boolean) {
        if (points >= this.star3) {
            return 3;
        }
        if (points >= this.star2) {
            return 2;
        }
        if (this.star1 && points >= this.star1) {
            return 1;
        }
        if (completed) {
            return 1;
        }
        return 0;
    }

    update(dt: number): BlockProp {
        return null;
    }
}

class Level1 extends Level {
    id = 1;
    name = 'Level 1';

    star2 = 390;
    star3 = 420;

    init() {
        this.clear();
        for (let x = -1; x < 2; x++) {
            this.blockProps.push(this.createBlock(x * 50, 0, 1, 0));
        }
    }
}

class Level2 extends Level {
    id = 2;
    name = 'Level 2';

    star2 = 390;
    star3 = 415;

    init() {
        this.clear();
        for (let x = -1; x < 2; x++) {
            this.blockProps.push(this.createBlock(x * 50, 10, 1, -1));
        }
        const points: cc.Vec2[] = [
            cc.v2(-50, -10),
            cc.v2(50, -10),
            cc.v2(50, -50),
            cc.v2(-50, -50)
        ]
        this.wallProps.push(this.createWall(points));
    }
}

class Level3 extends Level {
    id = 3;
    name = 'Level 3';

    star2 = 450;
    star3 = 500;

    init() {
        this.clear();
        for (let x = -2; x < 3; x++) {
            this.blockProps.push(this.createBlock(x * 50, 50, 1, -1,  0, 40, 40));
            this.blockProps.push(this.createBlock(x * 50, 0, x === 0 ? 3 : 1, -1,  0, 40, 40));
            this.blockProps.push(this.createBlock(x * 50, -50, 1, -1,  0, 40, 40));
        }
    }
}

class Level4 extends Level {
    id = 4;
    name = 'Level 4';

    star2 = 420;
    star3 = 463;
    
    init() {
        this.clear();
        for (let x = -2; x < 3; x++) {
            this.blockProps.push(this.createBlock(x * 50, 50, 1, -1,  0, 40, 40));
            this.blockProps.push(this.createBlock(x * 50, 0, x % 2 === 0 ? 3 : 2, -1,  0, 40, 40));
            this.blockProps.push(this.createBlock(x * 50, -50, 1, -1,  0, 40, 40));
        }
        const points: cc.Vec2[] = [
            cc.v2(-10, 10),
            cc.v2(10, 10),
            cc.v2(10, -10),
            cc.v2(-10, -10)
        ]
        this.wallProps.push(this.createWall(points, 0, -90, 0));
    }
}

class Level5 extends Level {
    id = 5;
    name = 'Level 5';

    star2 = 495;
    star3 = 595;

    init() {
        this.clear();
        for (let x = -2; x < 3; x++) {
            this.blockProps.push(this.createBlock(x * 50, 50, 1, -1, 0, 40, 40));
            this.blockProps.push(this.createBlock(x * 50, 0, x === 0 ? 3 : 1, x === 0 ? 10 : -1, 0, 40, 40));
            this.blockProps.push(this.createBlock(x * 50, -50, 1, -1, 0, 40, 40));
        }
    }
}

class Level6 extends Level {
    id = 6;
    name = 'Level 6';

    star2 = 500;
    star3 = 600;

    init() {
        this.clear();
        const sizeX = 45;
        const sizeY = 45;
        for (let x = -2; x < 3; x++) {
            this.blockProps.push(this.createBlock(x * 50, 50, 2, -1, 0, sizeX, sizeY));
            this.blockProps.push(this.createBlock(x * 50, 0, x === 0 ? 3 : 1, x === 0 ? 8 : -1, 0, sizeX, sizeY));
            this.blockProps.push(this.createBlock(x * 50, -50, 2, -1, 0, sizeX, sizeY));
        }
    }
}

class Level7 extends Level {
    id = 7;
    name = 'Level 7';

    star2 = 450;
    star3 = 490;

    init() {
        this.clear();
        for (let x = -2; x < 3; x++) {
            this.blockProps.push(this.createBlock(x * 50, 100, 1));
            this.blockProps.push(this.createBlock(x * 50, 50, 2));
            this.blockProps.push(this.createBlock(x * 50, -50, 2));
            this.blockProps.push(this.createBlock(x * 50, -100, 1));
        }
        const points = [cc.v2(-100, -20), cc.v2(100, -20), cc.v2(100, 20), cc.v2(-100, 20)];
        this.wallProps.push(this.createWall(points, 0, 0));
    }
}

class Level8 extends Level {
    id = 8;
    name = 'Level 8';

    star2 = 470;
    star3 = 530;

    init() {
        this.clear();
        for (let y = -2; y < 3; y++) {
            for (let x = -2; x < 3; x++) {
                this.blockProps.push(this.createBlock(x * 50, y * 50, Math.abs(Math.ceil(y / 2 + 1))));
            }
        }
    }
}

class Level9 extends Level {
    id = 9;
    name = 'Level 9';

    star2 = 460;
    star3 = 520;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            for (let y = -3; y < 4; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c < 4) {
                    this.blockProps.push(this.createBlock(x * 50, y * 50, c));
                }
            }
        }
    }
}

class Level10 extends Level {
    id = 10;
    name = 'Level 10';

    star2 = 800;
    star3 = 1000;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            this.blockProps.push(this.createBlock(x * 50, 50, 1, x === 0 ? 6 : -1));
        }
        for (let x = -3; x < 4; x++) {
            this.blockProps.push(this.createBlock(x * 50, 0, 2,));
            this.blockProps.push(this.createBlock(x * 50, -50, 3));
        }
    }
}

class Level11 extends Level {
    id = 11;
    name = 'Level 11';

    star2 = 500;
    star3 = 1200;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            for (let y = -3; y < 4; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c < 4) {
                    let b = 0;
                    if (c === 0) {
                        b = 4;
                    }
                    this.blockProps.push(this.createBlock(x * 50, y * 50, 5 - c, b));
                }
            }
        }
    }
}

class Level12 extends Level {
    id = 12;
    name = 'Level 12';

    star2 = 580;
    star3 = 610;

    init() {
        this.clear();
        for (let r = 20; r < 121; r += 50) {
            let angle = Math.PI / 8;
            if (r === 20) {
                angle = Math.PI / 1;
            }
            if (r === 70) {
                angle = Math.PI / 4;
            }
            for (let t = 0; t < 2 * Math.PI; t += angle) {
                this.blockProps.push(this.createBlock(r * Math.cos(t), r * Math.sin(t), 1, 0, 180 / Math.PI * t));
            }
        }
    }
}

class Level13 extends Level {
    id = 13;
    name = 'Level 13';

    star2 = 400;
    star3 = 420;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            for (let y = -3; y < 4; y++) {
                if (x < -1 || x > 1) {
                    if ( y < -1 || y > 1) {
                        this.blockProps.push(this.createBlock(x * 50, y * 50, 2));
                    }
                }
            }
        }
    }
}

class Level14 extends Level {
    id = 14;
    name = 'Level 14';

    star2 = 480;
    star3 = 590;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            for (let y = -3; y < 4; y++) {
                if (x < -1 || x > 1) {
                    if ( y < -1 || y > 1) {
                        this.blockProps.push(this.createBlock(x * 50, y * 50, 2));
                    }
                }
                if (Math.abs(x) === 1 && Math.abs(y) === 1) {
                    this.blockProps.push(this.createBlock(x * 50, y * 50, 1));
                }
                if (x === 0 && y === 0) {
                    this.blockProps.push(this.createBlock(x * 50, y * 50, 5, 5))
                }
            }
        }
    }
}

class Level15 extends Level {
    id = 15;
    name = 'Level 15';

    star2 = 800;
    star3 = 1110;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            for (let y = -3; y < 4; y++) {
                if (x < -1 || x > 1) {
                    if ( y < -1 || y > 1) {
                        this.blockProps.push(this.createBlock(x * 50, y * 50, 2));
                    }
                }
                if (Math.abs(x) <= 1 && Math.abs(y) <= 1) {
                    if (Math.abs(x) === 1 && Math.abs(y) === 1) {
                        this.blockProps.push(this.createBlock(x * 50, y * 50, 1));
                    } else {
                        if (x === 0 && y === 0) {
                            this.blockProps.push(this.createBlock(x * 50, y * 50, 5, 5))
                        } else {
                            this.blockProps.push(this.createBlock(x * 50, y * 50, 3, Math.floor(Math.random() * 5)));
                        }
                    }
                }
            }
        }
    }
}

class Level16 extends Level {
    id = 16;
    name = 'Level 16';

    star2 = 520;
    star3 = 570;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            this.blockProps.push(this.createBlock(x * 50, 100, 1));
            this.blockProps.push(this.createBlock(x * 50, 150, 2));
            this.blockProps.push(this.createBlock(x * 50, -100, 1));
            this.blockProps.push(this.createBlock(x * 50, -150, 2));
        }
    }
}

class Level17 extends Level {
    id = 17;
    name = 'Level 17';

    star2 = 1100;
    star3 = 1285;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            this.blockProps.push(this.createBlock(x * 50, 100, 1));
            this.blockProps.push(this.createBlock(x * 50, 150, 2));
            this.blockProps.push(this.createBlock(x * 50, 0, 4, 14));
            this.blockProps.push(this.createBlock(x * 50, -100, 2));
            this.blockProps.push(this.createBlock(x * 50, -150, 1));
        }
    }
}

class Level18 extends Level {
    id = 18;
    name = 'Level 18';

    star2 = 525;
    star3 = 560;

    init() {
        this.clear();
        for (let y = -3; y < 4; y++) {
            this.blockProps.push(this.createBlock(-150, y * 50, 1));
            this.blockProps.push(this.createBlock(-100, y * 50, 2));
            this.blockProps.push(this.createBlock(100, y * 50, 2));
            this.blockProps.push(this.createBlock(150, y * 50, 1));
        }
    }
}

class Level19 extends Level {
    id = 19;
    name = 'Level 19';

    star2 = 500;
    star3 = 540;

    init() {
        this.clear();
        for (let y = -3; y < 4; y++) {
            this.blockProps.push(this.createBlock(-150, y * 50, 2));
            this.blockProps.push(this.createBlock(-100, y * 50, 3));
            this.blockProps.push(this.createBlock(100, y * 50, 3));
            this.blockProps.push(this.createBlock(150, y * 50, 2));
        }
        this.blockProps.push(this.createBlock(0, 0, 5));
        this.blockProps.push(this.createBlock(0, -50, 4));
        this.blockProps.push(this.createBlock(0, 50, 4));
    }
}

class Level20 extends Level {
    id = 20;
    name = 'Level 20';

    star2 = 450;
    star3 = 500;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            this.blockProps.push(this.createBlock(x * 50, 100, 2));
            if (x !== 0 ) {
                this.blockProps.push(this.createBlock(x * 50, 50, 3));
                this.blockProps.push(this.createBlock(x * 50, -50, 3));
            }
            this.blockProps.push(this.createBlock(x * 50, -100, 2));
        }
        const points = [cc.v2(-100, -20), cc.v2(-40, -20), cc.v2(0, -60), cc.v2(40, -20), cc.v2(100, -20),
                        cc.v2(100, 20), cc.v2(40, 20), cc.v2(0, 60), cc.v2(-40, 20), cc.v2(-100, 20)];
        this.wallProps.push(this.createWall(points));
    }
}

class Level21 extends Level {
    id = 21;
    name = 'Level 21';

    star2 = 450;
    star3 = 500;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            this.blockProps.push(this.createBlock(x * 50, 100, 2));
            if (x !== 0 ) {
                this.blockProps.push(this.createBlock(x * 50, 50, 3));
                this.blockProps.push(this.createBlock(x * 50, -50, 3));
            }
            this.blockProps.push(this.createBlock(x * 50, -100, 2));
        }
        const points = [cc.v2(-200, -20), cc.v2(-40, -20), cc.v2(0, -60), cc.v2(40, -20), cc.v2(200, -20),
                        cc.v2(200, 20), cc.v2(40, 20), cc.v2(0, 60), cc.v2(-40, 20), cc.v2(-200, 20)];
        this.wallProps.push(this.createWall(points));
    }
}

class Level22 extends Level {
    id = 22;
    name = 'Level 22';

    star2 = 430;
    star3 = 470;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            if (x !== 0 ) {
                this.blockProps.push(this.createBlock(x * 50, 100, 2));
                this.blockProps.push(this.createBlock(x * 50, 50, 3));
                this.blockProps.push(this.createBlock(x * 50, -50, 3));
                this.blockProps.push(this.createBlock(x * 50, -100, 2));
            }
        }
        const points = [cc.v2(-200, -20), cc.v2(-30, -20), cc.v2(0, -180), cc.v2(30, -20), cc.v2(200, -20),
                        cc.v2(200, 20), cc.v2(30, 20), cc.v2(0, 180), cc.v2(-30, 20), cc.v2(-200, 20)];
        this.wallProps.push(this.createWall(points));
    }

}

class Level23 extends Level {
    id = 23;
    name = 'Level 23';

    star2 = 500;
    star3 = 730;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            for (let y = -1; y < 2; y++) {
                if (y !== 0) {
                    this.blockProps.push(this.createBlock(x * 50, y * 50, 2));
                }
            }
        }
        const points = [cc.v2(-200, -20), cc.v2(-30, -20), cc.v2(-35, 20), cc.v2(-200, 20)];
        this.wallProps.push(this.createWall(points));
        const points2 = [cc.v2(30, -20), cc.v2(200, -20), cc.v2(200, 20), cc.v2(35, 20)];
        this.wallProps.push(this.createWall(points2));
        this.blockProps.push(this.createBlock(0, 0, 4, 6));
    }
}

class Level24 extends Level {
    id = 24;
    name = 'Level 24';

    star2 = 600;
    star3 = 750;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                if (Math.abs(y) > 1) {
                    this.blockProps.push(this.createBlock(x * 50, y * 50, 2));
                }
            }
        }
        const points = [cc.v2(-200, -60), cc.v2(-30, -60), cc.v2(-35, 60), cc.v2(-200, 60)];
        this.wallProps.push(this.createWall(points));
        const points2 = [cc.v2(30, -60), cc.v2(200, -60), cc.v2(200, 60), cc.v2(35, 60)];
        this.wallProps.push(this.createWall(points2));
        this.blockProps.push(this.createBlock(0, 0, 5, 6));
    }
}

class Level25 extends Level {
    id = 25;
    name = 'Level 25';

    star2 = 600;
    star3 = 740;

    init() {
        this.clear();
        for (let y = -3; y < 4; y++) {
            for (let x = -2; x < 3; x++) {
                if (Math.abs(x) > 1) {
                    this.blockProps.push(this.createBlock(x * 50, y * 50, 2));
                }
            }
        }
        const points = [cc.v2(60, -200), cc.v2(65, -35), cc.v2(-65, -30), cc.v2(-60, -200)];
        this.wallProps.push(this.createWall(points));
        const points2 = [cc.v2(60, 200), cc.v2(65, 35), cc.v2(-65, 30), cc.v2(-60, 200)];
        this.wallProps.push(this.createWall(points2));
        this.blockProps.push(this.createBlock(0, 0, 5, 6));
    }
}

class Level26 extends Level {
    id = 26;
    name = 'Level 26';

    star2 = 520;
    star3 = 570;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                this.blockProps.push(this.createBlock(x * 50, y * 50, 2));
            }
        }
    }
}

class Level27 extends Level {
    id = 27;
    name = 'Level 27';

    star2 = 500;
    star3 = 590;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                const c = Math.abs(x) + Math.abs(y);
                this.blockProps.push(this.createBlock(x * 50, y * 50, c));
            }
        }
    }
}

class Level28 extends Level {
    id = 28;
    name = 'Level 28';

    star2 = 500;
    star3 = 560;

    init() {
        this.clear();
        const points = [cc.v2(0, -20), cc.v2(-20, 0), cc.v2(0, 20), cc.v2(20, 0)];
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c !== 0) {
                    this.blockProps.push(this.createBlock(x * 50, y * 50, c));
                } else {
                    this.wallProps.push(this.createWall(points, x * 50, y * 50));
                }
            }
        }
    }
}

class Level29 extends Level {
    id = 29;
    name = 'Level 29';

    star2 = 500;
    star3 = 560;

    init() {
        this.clear();
        const points = [cc.v2(0, -20), cc.v2(-20, 0), cc.v2(0, 20), cc.v2(20, 0)];
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c !== 0 && c !== 5) {
                    this.blockProps.push(this.createBlock(x * 50, y * 50, c));
                } else {
                    this.wallProps.push(this.createWall(points, x * 50, y * 50));
                }
            }
        }
    }
}

class Level30 extends Level {
    id = 30;
    name = 'Level 30';

    star2 = 1100;
    star3 = 1300;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            for (let y = -3; y < 4; y++) {
                if (x < -1 || x > 1) {
                    if ( y < -1 || y > 1) {
                        this.blockProps.push(this.createBlock(x * 50, y * 50, 2));
                    }
                }
                if (Math.abs(x) <= 1 && Math.abs(y) <= 1) {
                    if (Math.abs(x) === 1 && Math.abs(y) === 1) {
                        this.blockProps.push(this.createBlock(x * 50, y * 50, 1));
                    } else {
                        if (x === 0 && y === 0) {
                            this.blockProps.push(this.createBlock(x * 50, y * 50, 5, 5))
                        } else {
                            this.blockProps.push(this.createBlock(x * 50, y * 50, 3, Math.floor(Math.random() * 5)));
                        }
                    }
                }
            }
        }
        const points = [cc.v2(-25, -80), cc.v2(25, -80), cc.v2(15, 80), cc.v2(-15, 80)];
        this.wallProps.push(this.createWall(points, -200));
        this.wallProps.push(this.createWall(points, 200));
    }
}

class Level31 extends Level {
    id = 31;
    name = 'Level 31';

    star2 = 470;
    star3 = 490;

    init() {
        this.clear();
        const points = [cc.v2(0, 10), cc.v2(10, 0), cc.v2(0, -10), cc.v2(-10, 0)];
        for (let x = -3; x < 4; x++) {
            this.blockProps.push(this.createBlock(x * 50, -100, 2));
            this.blockProps.push(this.createBlock(x * 50, -50, 3));
            this.wallProps.push(this.createWall(points, x * 50));
            this.blockProps.push(this.createBlock(x * 50, 50, 3));
            this.blockProps.push(this.createBlock(x * 50, 100, 2));
        }
    }
}

class Level32 extends Level {
    id = 32;
    name = 'Level 32';

    star2 = 2000;
    star3 = 2400;

    init() {
        this.clear();
        const points = [cc.v2(0, 10), cc.v2(10, 0), cc.v2(0, -10), cc.v2(-10, 0)];
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                const c = Math.abs(x) + Math.abs(y);
                this.blockProps.push(this.createBlock(x * 50, y * 50, c, Math.floor(Math.random() * 50)));
            }
        }
    }
}

class Level33 extends Level {
    id = 33;
    name = 'Level 33';

    star2 = 500;
    star3 = 550;

    ballSpeed = 200;

    init() {
        this.clear();
        const points = [cc.v2(0, 10), cc.v2(10, 0), cc.v2(0, -10), cc.v2(-10, 0)];
        for (let x = -3; x < 4; x++) {
            this.blockProps.push(this.createBlock(x * 50, -100, 2));
            this.blockProps.push(this.createBlock(x * 50, -50, 3));
            this.wallProps.push(this.createWall(points, x * 50));
            this.blockProps.push(this.createBlock(x * 50, 50, 3));
            this.blockProps.push(this.createBlock(x * 50, 100, 2));
        }
    }
}

class Level34 extends Level {
    id = 34;
    name = 'Level 34';

    star2 = 500;
    star3 = 540;

    ballSize = 2;
    ballSpeed = 200;

    init() {
        this.clear();
        const points = [cc.v2(0, 10), cc.v2(10, 0), cc.v2(0, -10), cc.v2(-10, 0)];
        for (let x = -3; x < 4; x++) {
            this.blockProps.push(this.createBlock(x * 50, -100, 2));
            this.blockProps.push(this.createBlock(x * 50, -50, 3));
            this.wallProps.push(this.createWall(points, x * 50));
            this.blockProps.push(this.createBlock(x * 50, 50, 3));
            this.blockProps.push(this.createBlock(x * 50, 100, 2));
        }
    }
}

class Level35 extends Level {
    id = 35;
    name = 'Level 35';

    star2 = 450;
    star3 = 505;

    init() {
        this.clear();
        const points = [cc.v2(0, 10), cc.v2(10, 0), cc.v2(0, -10), cc.v2(-10, 0)];
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                if (y !== 0 && Math.abs(x) !== 3) {
                    this.blockProps.push(this.createBlock(x * 50, y * 50, 2));
                } else {
                    this.wallProps.push(this.createWall(points, x * 50, y * 50));
                }
            }
        }
    }
}

class Level36 extends Level {
    id = 36;
    name = 'Level 36';

    star2 = 340;
    star3 = 350;

    lives = 1;

    init() {
        this.clear();
        const points = [];
        let r = 260;
        for (let t = 0.1; t < Math.PI - 0.1; t += 0.1) {
            points.push(cc.v2(r * Math.cos(t), r * Math.sin(t)));
        }
        r = 240;
        for (let t = Math.PI - 0.1; t > 0; t -= 0.1) {
            points.push(cc.v2(r * Math.cos(t), r * Math.sin(t)));
        }
        this.wallProps.push(this.createWall(points));
        const points2 = [cc.v2(-100, -10), cc.v2(100, -10), cc.v2(100, 10), cc.v2(-100, 10)];
        this.wallProps.push(this.createWall(points2));
        this.blockProps.push(this.createBlock(0, 40, 2));
        
    }
}

class Level37 extends Level {
    id = 37;
    name = 'Level 37';

    star2 = 350;
    star3 = 380;

    init() {
        this.clear();
        const points = [];
        let r = 260;
        for (let t = 0.1; t < Math.PI - 0.1; t += 0.1) {
            points.push(cc.v2(r * Math.cos(t), r * Math.sin(t)));
        }
        r = 240;
        for (let t = Math.PI - 0.1; t > 0; t -= 0.1) {
            points.push(cc.v2(r * Math.cos(t), r * Math.sin(t)));
        }
        this.wallProps.push(this.createWall(points));
        const points2 = [cc.v2(-100, -10), cc.v2(-10, -10), cc.v2(0, -40), cc.v2(10, -10), cc.v2(100, -10),
                        cc.v2(100, 10), cc.v2(10, 10), cc.v2(0, 40), cc.v2(-10, 10), cc.v2(-100, 10)];
        this.wallProps.push(this.createWall(points2));

        for (let x = -3; x < 4; x++) {
            if (x !== 0) {
                this.blockProps.push(this.createBlock(x * 50, 40, 2));
            }
            this.blockProps.push(this.createBlock(x * 50, 90, 2));
        }
    }
}

class Level38 extends Level {
    id = 38;
    name = 'Level 38';

    star2 = 470;
    star3 = 500;

    init() {
        this.clear();
        const r = 220;
        for (let t = 0; t < Math.PI + 0.1; t += Math.PI / 14) {
            this.blockProps.push(this.createBlock(r * Math.cos(t), r * Math.sin(t), 1, 0, t * 180 / Math.PI));
        }
        for (let t = 0; t < Math.PI + 0.2; t += Math.PI / 10) {
            this.blockProps.push(this.createBlock((r - 70) * Math.cos(t), (r - 70) * Math.sin(t), 2, 0, t * 180 / Math.PI));
        }
    }
}

class Level39 extends Level {
    id = 39;
    name = 'Level 39';

    star2 = 600;
    star3 = 700;

    init() {
        this.clear();
        let r = 220;
        for (let t = 0; t < Math.PI + 0.1; t += Math.PI / 14) {
            this.blockProps.push(this.createBlock(r * Math.cos(t), r * Math.sin(t), 1, Math.floor(Math.random() * 100), t * 180 / Math.PI));
        }
        r = r - 70;
        for (let t = 0; t < Math.PI + 0.2; t += Math.PI / 10) {
            this.blockProps.push(this.createBlock(r * Math.cos(t), r * Math.sin(t), 2, 0, t * 180 / Math.PI));
        }
        r = r - 70;
        for (let t = 0; t < Math.PI + 0.2; t += Math.PI / 5) {
            this.blockProps.push(this.createBlock(r * Math.cos(t), r * Math.sin(t), 3, 0, t * 180 / Math.PI));
        }
        
        this.blockProps.push(this.createBlock(0, 0, 4, 0, 45));
    }
}

class Level40 extends Level {
    id = 40;
    name = 'Level 40';

    lives = 1;
    star2 = 530;
    star3 = 600;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                const c = Math.abs(x) + Math.abs(y);
                this.blockProps.push(this.createBlock(x * 50, y * 50, c, Math.floor(Math.random() * 150)));
            }
        }
    }
}

class Level41 extends Level {
    id = 41;
    name = 'Level 41';

    lives = 1;

    star2 = 340;
    star3 = 400;

    init() {
        this.clear();
        for (let y = -3; y < 4; y++) {
            for (let x = -2; x < 3; x++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c > 3) {
                    this.wallProps.push(this.createCircleWall(20, x * 50, y * 50));
                } else {
                    this.blockProps.push(this.createBlock(x * 50, y * 50, 3));
                }
            }
        }
    }
}

class Level42 extends Level {
    id = 42;
    name = 'Level 42';

    lives = 1;

    star2 = 900;
    star3 = 1100;

    grid: { x: number, y: number, blockId: number }[] = [];
    addBlocks: BlockProp[] = [];
    addedBlocks = 0;
    addLimit = 30;

    clear() {
        super.clear();
        this.events.forEach(event => cc.systemEvent.off(event));
        this.grid = [];
        this.addBlocks = [];
        this.addedBlocks = 0;
    }

    init() {
        this.clear();

        for (let x = 0; x < 6; x++) {
            for (let y = 0; y < 6; y++) {
                const dx = -125 + x * 50;
                const dy = -125 + y * 50;
                this.grid.push({ x: dx, y: dy, blockId: null });
                if (x > 1 && x < 5 && y === 3) {
                    const bp = this.createBlock(dx, dy, Math.floor(Math.random() * 5 + 1), Math.floor(Math.random() * 30 + 1));
                    bp.density = 0.001;
                    this.blockProps.push(bp);
                }
            }
        }

        this.events.push('levelBlockDestroy', 'levelBlockAdd');
        cc.systemEvent.on('levelBlockDestroy', this.onBlockDestroy, this);
        cc.systemEvent.on('levelBlockAdd', this.onBlockAdd, this);
    }

    onBlockDestroy(id: number) {
        const b = this.grid.find(g => g.blockId === id);
        if (b) {
            b.blockId = null;
        }
         
        let foundSpace = false;
        while(!foundSpace && this.addLimit > this.addedBlocks) {
            const position = Math.floor(Math.random() * this.grid.length);
            if (this.grid[position].blockId === null) {
                this.addBlocks.push(this.createBlock(this.grid[position].x, this.grid[position].y, Math.floor(Math.random() * 5 + 1), Math.floor(Math.random() * 60 + 1)));
                foundSpace = true;
                this.addedBlocks++;
            }
        }
    }

    onBlockAdd(block: Block) {
        this.grid.find(g => g.x === Math.round(block.node.position.x) && g.y === Math.round(block.node.position.y)).blockId = block.unique.id;
    }

    update(dt: number): BlockProp {
        if (this.addBlocks.length > 0) {
            return this.addBlocks.splice(0, 1)[0];
        }
        return null;
    }
}

class Level43 extends Level {
    id = 43;
    name = 'Level 43';

    lives = 2;
    ballSpeed = 175;
    star2 = 2000;
    star3 = 2700;

    init() {
        this.clear();
        for (let x = 0; x < 6; x++) {
            for (let y = 0; y < 6; y++) {
                const dx = -125 + x * 50;
                const dy = -125 + y * 50;
                const bp = this.createBlock(dx, dy, Math.floor(Math.random() * 5 + 1), Math.floor(Math.random() * 30 + 1));
                bp.density = 0.001;
                this.blockProps.push(bp);
            }
        }
    }
}

class Level44 extends Level {
    id = 44;
    name = 'Level 44';

    star2 = 400;
    star3 = 450;

    lives = 2;
    ballSpeed = 175;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (x !== 0 && y !== 0) {
                    this.blockProps.push(this.createBlock(x * 50, y * 50, c));
                } else {
                    this.wallProps.push(this.createCircleWall(20, x * 50, y * 50));
                }
            }
        }
    }
}

class Level45 extends Level {
    id = 45;
    name = 'Level 45';

    star2 = 300;
    star3 = 450;

    init() {
        this.clear();
        for (let y = -3; y < 4; y++) {
            for (let x = -2; x < 3; x++) {
                if (Math.abs(x) > 1 && (Math.abs(y) > 1 && x > 0)) {
                    this.blockProps.push(this.createBlock(x * 50, y * 50, 2));
                }
            }
        }
        const points = [cc.v2(60, -200), cc.v2(65, -35), cc.v2(-65, -30), cc.v2(-60, -200)];
        this.wallProps.push(this.createWall(points));
        const points2 = [cc.v2(60, 200), cc.v2(65, 35), cc.v2(-65, 30), cc.v2(-60, 200)];
        this.wallProps.push(this.createWall(points2));
        const points3 = [cc.v2(-60, 60), cc.v2(-120, 60), cc.v2(-120, -60), cc.v2(-60, -60),
            cc.v2(-60, -70), cc.v2(-130, -70), cc.v2(-130, 70), cc.v2(-60, 70)];
        this.wallProps.push(this.createWall(points3));
        this.blockProps.push(this.createBlock(0, 0, 5, 6));
        this.blockProps.push(this.createBlock(-100, 0, 1));
    }
}

class Level46 extends Level {
    id = 46;
    name = 'Level46';

    lives = 2;
    ballSpeed = 175;

    star2 = 500;
    star3 = 540;

    init() {
        this.clear();
        const points = [cc.v2(10,0), cc.v2(-10, 0), cc.v2(-10, 290), cc.v2(10, 290)];
        this.wallProps.push(this.createWall(points));
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                if (x !== 0 || y < 0) {
                    const c = 4 - Math.abs(x) + Math.abs(y);
                    this.blockProps.push(this.createBlock(x * 50, y * 50, c));
                }
            }
        }
    }
}

class Level47 extends Level {
    id = 47;
    name = 'Level 47';

    star2 = 900;
    star3 = 1200;

    lives = 1;
    ballSpeed = 175;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                const c = 4 - Math.abs(x) + Math.abs(y);
                this.blockProps.push(this.createBlock(x * 50, y * 50, c, Math.floor(Math.random() * 100)));
            }
        }
    }
}

class Level48 extends Level {
    id = 48;
    name = 'Level 48';

    star2 = 440;
    star3 = 520;

    lives = 1;
    ballSpeed = 175;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                const c = 4 - Math.abs(x) + Math.abs(y);
                if (c > 4) {
                    this.wallProps.push(this.createCircleWall(20, x * 50, y * 50));
                } else {
                    const block = this.createBlock(x * 50, y * 50, c);
                    block.density = 0.0008;
                    this.blockProps.push(block);
                }
            }
        }
    }
}

class Level49 extends Level {
    id = 49;
    name = 'Level 49';

    star2 = 350;
    star3 = 420;

    ballSpeed = 180;
    lives = 1;

    init() {
        this.clear();
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                const c = 4 - Math.abs(x) + Math.abs(y);
                if (c > 4 || (Math.abs(x) === 3 && Math.abs(y) === 2)) {
                    this.wallProps.push(this.createCircleWall(20, x * 50, y * 50));
                } else {
                    const block = this.createBlock(x * 50, y * 50, c);
                    block.density = 0.0008;
                    this.blockProps.push(block);
                }
            }
        }
    }
}

class Level50 extends Level {
    id = 50;
    name = 'Level 50';

    star2 = 500;
    star3 = 600;

    init() {
        this.clear();
        const radius = 150;
        const extra = 140;
        const points: cc.Vec2[] = [];
        const points2: cc.Vec2[] = [];

        for (let t = 0; t <= 3.141; t += 0.157) {
            points.push(cc.v2(radius * Math.cos(t), radius * Math.sin(t)));
            points2.push(cc.v2((radius + extra) * Math.cos(t), (radius + extra) * Math.sin(t)));
        }
        for (let t = 3.14; t >= -0.01; t -= 0.157) {
            points.push(cc.v2((radius + 12) * Math.cos(t), (radius + 12) * Math.sin(t)));
            points2.push(cc.v2((radius + extra + 12) * Math.cos(t), (radius + extra + 12) * Math.sin(t)));
        }
        this.wallProps.push(this.createWall(points));
        this.wallProps.push(this.createWall(points2));

        for (let x = -1; x < 2; x++) {
            this.blockProps.push(this.createBlock(x * 50, 10, 1, Math.floor(Math.random() * 20)));
        }

        for (let t = 0.628; t <= 3.14 - 0.628; t += 0.314) {
            const radius = 230;
            this.blockProps.push(this.createBlock(radius * Math.cos(t), radius * Math.sin(t), 3, -1, t / 3.14 * 180, 40, 40));
        }
    }
}

class Level51 extends Level {
    id = 51;
    name = 'Level 51';

    star2 = 400;
    star3 = 600;

    init() {
        this.clear();
        const radius = 180;
        const extra = 110;
        const points: cc.Vec2[] = [];
        const points2: cc.Vec2[] = [];

        for (let t = 0; t <= 3.141; t += 0.157) {
            points.push(cc.v2(radius * Math.cos(t), radius * Math.sin(t)));
            points2.push(cc.v2((radius + extra) * Math.cos(t), (radius + extra) * Math.sin(t)));
        }
        for (let t = 3.14; t >= -0.01; t -= 0.157) {
            points.push(cc.v2((radius + 12) * Math.cos(t), (radius + 12) * Math.sin(t)));
            points2.push(cc.v2((radius + extra + 12) * Math.cos(t), (radius + extra + 12) * Math.sin(t)));
        }
        this.wallProps.push(this.createWall(points));
        this.wallProps.push(this.createWall(points2));

        for (let x = -1; x < 2; x++) {
            this.blockProps.push(this.createBlock(x * 50, 10, 1, Math.floor(Math.random() * 20)));
        }

        for (let t = 0.628; t <= 3.14 - 0.628; t += 0.314) {
            const radius = 230;
            this.blockProps.push(this.createBlock(radius * Math.cos(t), radius * Math.sin(t), 3, -1, t / 3.14 * 180, 40, 40));
        }
    }
}

class Level52 extends Level {
    id = 52;
    name = 'Level 52';

    star2 = 800;
    star3 = 1600;

    init() {
        this.clear();
        const radius = 150;
        const extra = 140;
        const points: cc.Vec2[] = [];
        const points2: cc.Vec2[] = [];

        for (let t = 0; t <= 3.141; t += 0.157) {
            points.push(cc.v2(radius * Math.cos(t), radius * Math.sin(t)));
            points2.push(cc.v2((radius + extra) * Math.cos(t), (radius + extra) * Math.sin(t)));
        }
        for (let t = 3.14; t >= -0.01; t -= 0.157) {
            points.push(cc.v2((radius + 12) * Math.cos(t), (radius + 12) * Math.sin(t)));
            points2.push(cc.v2((radius + extra + 12) * Math.cos(t), (radius + extra + 12) * Math.sin(t)));
        }
        this.wallProps.push(this.createWall(points));
        this.wallProps.push(this.createWall(points2));

        for (let x = -3; x < 4; x++) {
            if (Math.abs(x) < 3) {
                this.blockProps.push(this.createBlock(x * 50, 70, 6, Math.floor(Math.random() * 100)));
                if (Math.abs(x) < 2) {
                    this.wallProps.push(this.createCircleWall(20, x * 50, 20));
                }
            }
            this.blockProps.push(this.createBlock(x * 50, -20, 1, Math.floor(Math.random() * 50)));
            this.blockProps.push(this.createBlock(x * 50, -70, 4, Math.floor(Math.random() * 50)));
        }

        for (let t = 0.628; t <= 3.14 - 0.628; t += 0.314) {
            const radius = 230;
            this.blockProps.push(this.createBlock(radius * Math.cos(t), radius * Math.sin(t), 3, -1, t / 3.14 * 180, 40, 40));
        }
    }
}

class Level53 extends Level {
    id = 53;
    name = 'Level 53';

    star2 = 360;
    star3 = 400;

    ballSpeed = 200;
    lives = 1;

    init() {
        this.clear();
        let r = 160;
        for (let t = 0; t < 2 * Math.PI; t += Math.PI / 8) {
            this.blockProps.push(this.createBlock(r * Math.cos(t), r * Math.sin(t), 5, 0, 180 / Math.PI * t));
        }
    }
}

class Level54 extends Level {
    id = 54;
    name = 'Level 54';

    star2 = 600;
    star3 = 750;

    ballSpeed = 200;
    lives = 2;

    init() {
        this.clear();
        let r = 160;
        for (let t = 0; t < 2 * Math.PI; t += Math.PI / 8) {
            this.blockProps.push(this.createBlock(r * Math.cos(t), r * Math.sin(t), 5, 0, 180 / Math.PI * t));
        }
        for (let x = -2; x < 3; x++) {
            for (let y = -2; y < 3; y++) {
                if (Math.abs(x) + Math.abs(y) < 4) {
                    this.blockProps.push(this.createBlock(x * 50, y * 50, 3, Math.floor(Math.random() * 77)));
                }
            }
        }
    }
}

class Level55 extends Level {
    id = 55;
    name = 'Level 55';

    star2 = 800;
    star3 = 1200;

    ballSpeed = 200;
    lives = 1;

    init() {
        this.clear();
        let r = 160;
        for (let t = 0; t < 2 * Math.PI; t += Math.PI / 8) {
            this.blockProps.push(this.createBlock(r * Math.cos(t), r * Math.sin(t), 5, 0, 180 / Math.PI * t));
        }
        for (let x = -2; x < 3; x++) {
            for (let y = -2; y < 3; y++) {
                if (Math.abs(x) + Math.abs(y) < 4 && (Math.abs(x) + Math.abs(y)) % 2 === 1) {
                    this.blockProps.push(this.createBlock(x * 50, y * 50, 3, Math.floor(Math.random() * 77)));
                }
            }
        }
    }
}

class Level56 extends Level {
    id = 56;
    name = 'Level 56';

    star2 = 1000;
    star3 = 1250;

    init() {
        this.clear();
        const radius = 150;
        const extra = 140;
        const points: cc.Vec2[] = [];
        const points2: cc.Vec2[] = [];

        for (let t = 0; t <= 3.141; t += 0.157) {
            points.push(cc.v2(radius * Math.cos(t), radius * Math.sin(t)));
            points2.push(cc.v2((radius + extra) * Math.cos(t), (radius + extra) * Math.sin(t)));
        }
        for (let t = 3.14; t >= -0.01; t -= 0.157) {
            points.push(cc.v2((radius + 12) * Math.cos(t), (radius + 12) * Math.sin(t)));
            points2.push(cc.v2((radius + extra + 12) * Math.cos(t), (radius + extra + 12) * Math.sin(t)));
        }
        this.wallProps.push(this.createWall(points));
        this.wallProps.push(this.createWall(points2));

        for (let x = -3; x < 4; x++) {
            if (Math.abs(x) < 3) {
                this.blockProps.push(this.createBlock(x * 50, 70, 6, Math.floor(Math.random() * 100)));
                this.wallProps.push(this.createCircleWall(10, x * 50, 20));
            }
            this.blockProps.push(this.createBlock(x * 50, -20, 1, 15));
            this.blockProps.push(this.createBlock(x * 50, -70, 4, Math.floor(Math.random() * 50)));
        }

        for (let t = 0.628; t <= 3.14 - 0.628; t += 0.314) {
            const radius = 230;
            this.blockProps.push(this.createBlock(radius * Math.cos(t), radius * Math.sin(t), 3, -1, t / 3.14 * 180, 40, 40));
        }
    }
}

class Level57 extends Level {
    id = 57;
    name = 'Level 57';

    star2 = 8000;
    star3 = 10000;

    init() {
        this.clear();
        for (let x = -7; x < 8; x++) {
            for (let y = -7; y < 8; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c < 13) {
                    const block = this.createBlock(x * 25, y * 25, 5, Math.floor(Math.random() * 100), 0, 20, 20);
                    block.density = 0.0016;
                    this.blockProps.push(block);
                }
            }
        }
    }
}

class Level58 extends Level {
    id = 58;
    name = 'Level 58';

    star2 = 6000;
    star3 = 9000;

    ballSpeed = 190;

    init() {
        this.clear();
        for (let x = -7; x < 8; x++) {
            for (let y = -7; y < 8; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c < 13) {
                    const block = this.createBlock(x * 25, y * 25, Math.floor(c / 3 + 1), Math.floor(Math.random() * 100), 0, 20, 20);
                    block.density = 0.0016;
                    this.blockProps.push(block);
                }
            }
        }
    }
}

class Level59 extends Level {
    id = 59;
    name = 'Level 59';

    star2 = 6000;
    star3 = 9000;

    ballSpeed = 200;

    init() {
        this.clear();
        for (let x = -7; x < 8; x++) {
            for (let y = -7; y < 8; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c < 13 && c % 2 === 1) {
                    const block = this.createBlock(x * 25, y * 25, Math.floor(c / 3 + 1), Math.floor(Math.random() * 100), 0, 20, 20);
                    block.density = 0.0016;
                    this.blockProps.push(block);
                }
            }
        }
    }
}

class ExtraRepelProp extends ExtraProp {
    update(balls: cc.Node[]) {
        const position = this.extra.position;
        balls.forEach(ball => {
            const bp = ball.position;
            const p = position.sub(bp);
            if (p.mag() < 200) {
                const rb = ball.getComponent(cc.RigidBody);
                rb.applyForceToCenter(p.normalizeSelf().mulSelf(-0.001), true);
            }
        });
    }
}

class Level60 extends Level {
    id = 60;
    name = 'Level 60';

    star2 = 4000;
    star3 = 6500;

    addLimit = 50;
    addedBlocks = 0;

    grid: { x: number, y: number, blockId: number }[] = [];
    addBlocks: BlockProp[] = [];

    private player: PlayerNode;

    clear() {
        super.clear();
        this.grid = [];
        this.addBlocks = [];
        this.extras = []
        this.extraProps = [];
        this.blockProps = [];
        this.addedBlocks = 0;
        this.completed = false;
    }

    init() {
        this.clear();

        this.player = cc.director.getScene().getChildByName('Player').getComponent('Player');

        for (let x = 0; x < 6; x++) {
            for (let y = 0; y < 6; y++) {
                const dx = -125 + x * 50;
                const dy = -125 + y * 50;
                if (dx >= -50 && dx <= 50 && dy >= -50 && dy <= 50) {

                } else {
                    this.grid.push({ x: dx, y: dy, blockId: null });
                    const bp = this.createBlock(dx, dy, Math.floor(Math.random() * 5 + 1), Math.floor(Math.random() * 30 + 1));
                    bp.density = 0.001;
                    this.blockProps.push(bp);
                }
            }
        }

        const node = new cc.Node('extra');
        const sprite = node.addComponent(cc.Sprite);
        sprite.spriteFrame = this.player.sprites.atlas.getSpriteFrame('hypno');
        node.width = 40;
        node.height = 40;
        node.position = cc.v2(0, 0);
        const pcc = node.addComponent(cc.PhysicsCircleCollider);
        pcc.radius = 20;
        pcc.density = 1;
        const ep = new ExtraRepelProp();
        ep.extra = node;
        this.extraProps.push(ep);

        this.events.push('levelBlockDestroy', 'levelBlockAdd');
        cc.systemEvent.on('levelBlockDestroy', this.onBlockDestroy, this);
        cc.systemEvent.on('levelBlockAdd', this.onAddBlock, this);
    }

    update(): BlockProp {
        if (this.addBlocks.length > 0) {
            return this.addBlocks.splice(0, 1)[0];
        }
        return null;
    }

    onBlockDestroy(id: number) {
        const b = this.grid.find(b => b.blockId === id);
        if (b) {
            b.blockId = null;
        }

        if (this.addedBlocks > this.addLimit) {
            //this.completed = true;
            return;
        }

        if (this.blocks.length < 12) {
            let foundSpace = false;
            while (!foundSpace) {
                const i = Math.floor(Math.random() * this.grid.length);
                if (this.grid[i].blockId === null) {
                    foundSpace = true;
                    const c = Math.floor(Math.random() * 6) + 1;
                    const bp = this.createBlock(this.grid[i].x, this.grid[i].y, c, Math.floor(Math.random() * 30), 0, 40, 40);
                    bp.density = 0.001;
                    this.addBlocks.push(bp);
                }
            }
        }
        this.addedBlocks++;
    }

    onAddBlock(block: Block) {
        this.grid.find(g => g.x === Math.round(block.node.position.x) && g.y === Math.round(block.node.position.y)).blockId = block.unique.id;
    }
}

class Level61 extends Level {
    id = 61;
    name = 'Level 61';

    star2 = 450;
    star3 = 510;

    lives = 2;
    ballSpeed = 175;

    init() {
        this.clear();
        const points = [cc.v2(10,0), cc.v2(-10, 0), cc.v2(-10, 290), cc.v2(10, 290)];
        this.wallProps.push(this.createWall(points));
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                if (x !== 0 || y < -1) {
                    const c = 4 - Math.abs(x) + Math.abs(y);
                    this.blockProps.push(this.createBlock(x * 50, y * 50, c));
                }
            }
        }

        const node = new cc.Node('extra');
        const sprite = node.addComponent(cc.Sprite);
        sprite.spriteFrame = cc.director.getScene().getChildByName('Player').getComponent('Player').sprites.atlas.getSpriteFrame('hypno');
        node.width = 40;
        node.height = 40;
        node.position = cc.v2(0, 0);
        const pcc = node.addComponent(cc.PhysicsCircleCollider);
        pcc.radius = 20;
        pcc.density = 1;
        const ep = new ExtraRepelProp();
        ep.extra = node;
        this.extraProps.push(ep);
    }
}

class Level62 extends Level {
    id = 62;
    name = 'Level 62';

    star2 = 420;
    star3 = 450;

    lives = 1;

    init() {
        this.clear();
        const points = [cc.v2(10,0), cc.v2(-10, 0), cc.v2(-10, 290), cc.v2(10, 290)];
        this.wallProps.push(this.createWall(points));
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                if (x !== 0 || y < -1) {
                    const c = 4 - Math.abs(x) + Math.abs(y);
                    if (c < 2 || c % 3 === 1) {
                        const points = [cc.v2(10, 0), cc.v2(0, 10), cc.v2(-10, 0), cc.v2(0, -10)];
                        this.wallProps.push(this.createWall(points, x * 50, y * 50));
                    } else {
                        this.blockProps.push(this.createBlock(x * 50, y * 50, c));
                    }
                }
            }
        }

        const node = new cc.Node('extra');
        const sprite = node.addComponent(cc.Sprite);
        sprite.spriteFrame = cc.director.getScene().getChildByName('Player').getComponent('Player').sprites.atlas.getSpriteFrame('hypno');
        node.width = 40;
        node.height = 40;
        node.position = cc.v2(0, 0);
        const pcc = node.addComponent(cc.PhysicsCircleCollider);
        pcc.radius = 20;
        pcc.density = 1;
        const ep = new ExtraRepelProp();
        ep.extra = node;
        this.extraProps.push(ep);
    }
}

class Level63 extends Level {
    id = 63;
    name = 'Level 63';

    star2 = 1000;
    star3 = 1100;

    lives = 1;
    ballSpeed = 200;

    init() {
        this.clear();
        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                this.blockProps.push(this.createBlock(x * 40, y * 40, 4, 0, 0, 35, 35));
            }
        }
    }
}

class Level64 extends Level {
    id = 64;
    name = 'Level 64';

    star2 = 4500;
    star3 = 6000;

    lives = 1;
    ballSpeed = 200;
    ballSize = 1.6;

    init() {
        this.clear();
        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const c = Math.round((Math.abs(x) + Math.abs(y)) / 2);
                if (Math.abs(x) === 4 && Math.abs(y) === 4) {
                    const points = [cc.v2(10, 0), cc.v2(0, 10), cc.v2(-10, 0), cc.v2(0, -10)];
                    this.wallProps.push(this.createWall(points, x * 40, y * 40));
                } else {
                    const block = this.createBlock(x * 40, y * 40, c, Math.floor(Math.random() * 100), 0, 35, 35);
                    block.density = 0.0015;
                    this.blockProps.push(block);
                }
            }
        }
    }
}

class Level65 extends Level {
    id = 65;
    name = 'Level 65';

    star2 = 4000;
    star3 = 5500;

    lives = 1;
    ballSpeed = 200;
    ballSize = 1.6;

    init() {
        this.clear();
        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const c = Math.round((Math.abs(x) + Math.abs(y)) / 2);
                if (Math.abs(x) === 4 && Math.abs(y) === 4 || Math.abs(x) === 4 && y === 0) {
                    const points = [cc.v2(10, 0), cc.v2(0, 10), cc.v2(-10, 0), cc.v2(0, -10)];
                    this.wallProps.push(this.createWall(points, x * 40, y * 40));
                } else {
                    const block = this.createBlock(x * 40, y * 40, c, Math.floor(Math.random() * 100), 0, 35, 35);
                    block.density = 0.0015;
                    this.blockProps.push(block);
                }
            }
        }
    }
}

class Level66 extends Level {
    id = 66;
    name = 'Level 66';

    star2 = 1000;
    star3 = 2000;

    lives = 2;
    ballSpeed = 175;

    init() {
        this.clear();
        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const c = Math.round((Math.abs(x) + Math.abs(y)) / 2);
                if ((Math.abs(x) + Math.abs(y)) % 2 === 1) {
                    const block = this.createBlock(x * 40, y * 40, c, Math.floor(Math.random() * 100), 0, 35, 35);
                    block.density = 0.0015;
                    this.blockProps.push(block);
                }
            }
        }
    }
}

class Level67 extends Level {
    id = 67;
    name = 'Level 67';

    star2 = 1500;
    star3 = 2500;
     
    lives = 2;
    ballSpeed = 175;

    init() {
        this.clear();
        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c % 2 === 1) {
                    const block = this.createBlock(x * 40, y * 40, Math.round(c / 2), Math.floor(Math.random() * 100), 0, 35, 35);
                    block.density = 0.0015;
                    this.blockProps.push(block);
                } else {
                    this.blockProps.push(this.createBlock(x * 40, y * 40, 1, 0, 0, 20, 20));
                }
            }
        }
    }
}

class Level68 extends Level {
    id = 68;
    name = 'Level 68';

    star2 = 3500;
    star3 = 4200;

    lives = 1;
    ballSpeed = 190;

    init() {
        this.clear();
        this.wallProps.push(this.createCircleWall(40, 0, 0));
        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c > 2) {
                    this.blockProps.push(this.createBlock(x * 40, y * 40, Math.round(c / 2), Math.floor(Math.random() * 100), 0, 30, 30));
                }
            }
        }
    }
}

class Level69 extends Level {
    id = 69;
    name = 'Level 69';

    star2 = 850;
    star3 = 1000;

    lives = 1;
    ballSpeed = 200;

    init() {
        this.clear();
        const points: cc.Vec2[] = [];
        for (let t = 0; t < Math.PI * 2; t += 0.1) {
            points.push(cc.v2(60 * Math.cos(t), 80 * Math.sin(t)));
        }
        this.wallProps.push(this.createWall(points));
        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c > 2 && Math.abs(y) > 3) {
                    this.blockProps.push(this.createBlock(x * 40, y * 40, Math.round(c / 2), Math.floor(Math.random() * 100), 0, 30, 30));
                }
            }
        }
    }
}

class Level70 extends Level {
    id = 70;
    name = 'Level 70';

    star2 = 5500;
    star3 = 8000;

    lives = 1;
    ballSpeed = 200;

    init() {
        this.clear();
        const points: cc.Vec2[] = [];
        for (let t = 0; t < Math.PI * 2; t += 0.1) {
            points.push(cc.v2(60 * Math.cos(t), 80 * Math.sin(t)));
        }
        this.wallProps.push(this.createWall(points));
        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c > 3 || Math.abs(y) > 3) {
                    this.blockProps.push(this.createBlock(x * 40, y * 40, Math.round(c / 2), Math.floor(Math.random() * 100), 0, 30, 30));
                }
            }
        }
    }
}

class Level71 extends Level {
    id = 71;
    name = 'Level 71';

    star2 = 5500;
    star3 = 8000;

    lives = 1;
    ballSpeed = 200;

    init() {
        this.clear();
        const points: cc.Vec2[] = [];
        for (let t = 0; t < Math.PI * 2; t += 0.1) {
            points.push(cc.v2(40 * Math.cos(t), 80 * Math.sin(t)));
        }
        this.wallProps.push(this.createWall(points));
        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if ((c > 2 || Math.abs(y) > 3) && c < 8) {
                    this.blockProps.push(this.createBlock(x * 40, y * 40, Math.round(c / 2), Math.floor(Math.random() * 100), 0, 30, 30));
                } else {
                    if (c === 8) {
                        this.wallProps.push(this.createCircleWall(15, x * 40, y * 40));
                    }
                }
            }
        }
    }
}

class Level72 extends Level {
    id = 72;
    name = 'Level 72';
    
    star2 = 800;
    star3 = 1600;

    lives = 1;
    ballSpeed = 200;

    init() {
        this.clear();
        const radius = 150;
        const extra = 140;
        const points: cc.Vec2[] = [];
        const points2: cc.Vec2[] = [];

        for (let t = 0; t <= 3.141; t += 0.157) {
            points.push(cc.v2(radius * Math.cos(t), radius * Math.sin(t)));
            points2.push(cc.v2((radius + extra) * Math.cos(t), (radius + extra) * Math.sin(t)));
        }
        for (let t = 3.14; t >= -0.01; t -= 0.157) {
            points.push(cc.v2((radius + 12) * Math.cos(t), (radius + 12) * Math.sin(t)));
            points2.push(cc.v2((radius + extra + 12) * Math.cos(t), (radius + extra + 12) * Math.sin(t)));
        }
        this.wallProps.push(this.createWall(points));
        this.wallProps.push(this.createWall(points2));

        for (let x = -3; x < 4; x++) {
            if (Math.abs(x) < 3) {
                this.blockProps.push(this.createBlock(x * 50, 70, 6, Math.floor(Math.random() * 100)));
                if (Math.abs(x) < 2) {
                    this.wallProps.push(this.createCircleWall(20, x * 50, 20));
                }
            }
            this.blockProps.push(this.createBlock(x * 50, -20, 1, Math.floor(Math.random() * 50)));
            this.blockProps.push(this.createBlock(x * 50, -70, 4, Math.floor(Math.random() * 50)));
        }

        for (let t = 0.628; t <= 3.14 - 0.628; t += 0.314) {
            const radius = 230;
            this.blockProps.push(this.createBlock(radius * Math.cos(t), radius * Math.sin(t), 3, -1, t / 3.14 * 180, 40, 40));
        }
    }
}

class Level73 extends Level {
    id = 73;
    name = 'Level 73';

    lives = 1;
    ballSpeed = 200;

    star2 = 2200;
    star3 = 5000;

    init() {
        this.clear();
        const points: cc.Vec2[] = [];
        for (let t = 0; t < Math.PI * 2; t += 0.1) {
            points.push(cc.v2(7 * Math.cos(t), 17 * Math.sin(t)));
        }
        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c > 2 && c !== 8) {
                    const yy = Math.sin(x % Math.PI) * 10 + y * 40;
                    const block = this.createBlock(x * 40, yy, Math.round(c / 2), Math.floor(Math.random() * 100), 0, 30, 30);
                    block.density = 0.0015;
                    this.blockProps.push(block);
                } else {
                    if (c > 1 && c !== 8) {
                        this.wallProps.push(this.createWall(points, x * 40, y * 40));
                    }
                }
            }
        }
    }
}

class Level74 extends Level {
    id = 74;
    name = 'Level 74';

    star2 = 3600;
    star3 = 7000;

    ballSpeed = 200;
    lives = 1;

    init() {
        this.clear();
        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c < 8) {
                    const yy = Math.sin(x % Math.PI) * 15 + y * 40;
                    const xx = Math.sin(y % Math.PI) * 15 + x * 40;
                    const block = this.createBlock(xx, yy, Math.round(c / 2 + 1), Math.floor(Math.random() * 100), x, 30, 30);
                    block.density = 0.003;
                    this.blockProps.push(block);
                }
            }
        }
    }
}

class Level75 extends Level {
    id = 75;
    name = 'Level 75';

    star2 = 3100;
    star3 = 4500;

    ballSpeed = 200;
    lives = 1;

    init() {
        this.clear();
        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c < 8 && c > 2) {
                    const yy = Math.sin(x % Math.PI) * 15 + y * 40;
                    const xx = Math.sin(y % Math.PI) * 15 + x * 40;
                    const block = this.createBlock(xx, yy, Math.round(c / 2 + 1), Math.floor(Math.random() * 100), x, 30, 30);
                    block.density = 0.003;
                    this.blockProps.push(block);
                }
            }
        }
        const points: cc.Vec2[] = [];
        for (let t = 0; t < Math.PI * 2; t += 0.1) {
            points.push(cc.v2(40 * Math.cos(t), 60 * Math.sin(t)));
        }
        this.wallProps.push(this.createWall(points));
    }
}

class Level76 extends Level {
    id = 76;
    name = 'Level 76';

    star2 = 1000;
    star3 = 2000;

    ballSpeed = 170;
    paddleSize = -0.5;

    init() {
        this.clear();
        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const c = Math.round((Math.abs(x) + Math.abs(y)) / 2);
                if ((Math.abs(x) + Math.abs(y)) % 2 === 1) {
                    const block = this.createBlock(x * 40, y * 40, c, Math.floor(Math.random() * 100), 0, 35, 35);
                    block.density = 0.0015;
                    this.blockProps.push(block);
                }
            }
        }
    }
}

class Level77 extends Level {
    id = 77;
    name = 'Level 77';

    lives = 2;
    ballSpeed = 175;

    star2 = 450;
    star3 = 530;

    init() {
        this.clear();
        const points = [cc.v2(10, 300), cc.v2(-10, 300), cc.v2(-10, 240), cc.v2(10, 240)];
        this.wallProps.push(this.createWall(points));
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                //if (Math.abs(x) + Math.abs(y) % 2 === 1) {
                    this.blockProps.push(this.createBlock(x * 50, y * 50, 3));
                //}
            }
        }
    }
}

class Level78 extends Level {
    id = 78;
    name = 'Level 78';

    star2 = 4000;
    star3 = 8000;

    ballSpeed = 190;
    lives = 1;

    grid: { x: number, y: number, id: number }[] = [];
    addBlock: BlockProp[] = [];
    addedBlocks = 0;
    addLimit = 100;

    clear() {
        super.clear();
        this.grid = [];
        this.addBlock = [];
        this.addedBlocks = 0;
    }

    init() {
        this.clear();

        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const xx = Math.sin(y % Math.PI) * 5 + x * 40;
                const yy = Math.sin(x % Math.PI) * 5 + y * 40;
                const c = Math.abs(x) + Math.abs(y);
                if (c < 8) {
                    this.grid.push({ x: xx, y: yy, id: null });
                }
            }
        }

        for (let add = 0; add < 40; add++) {
            let foundSpace = false;
            while (!foundSpace) {
                const i = Math.floor(Math.random() * this.grid.length);
                const g = this.grid[i];
                if (g && g.id === null) {
                    if (!this.blockProps.find(b => b.x === g.x && b.y === g.y)) {
                        this.blockProps.push(this.createBlock(g.x, g.y, 3, Math.floor(Math.random() * 100), 0, 35, 35));
                        foundSpace = true;
                    }
                }
            }
        }

        cc.systemEvent.on('levelBlockDestroy', this.onBlockDestroy, this);
        cc.systemEvent.on('levelBlockAdd', this.onBlockAdd, this);
        this.events.push('levelBlockDestroy', 'levelBlockAdd');
    }

    update(dt: number): BlockProp {
        if (this.addBlock.length > 0) {
            return this.addBlock.splice(0, 1)[0];
        }
        return null;
    }

    onBlockDestroy(id: number) {
        const i = this.grid.findIndex(b => b.id === id);
        if (i >= 0) {
            this.grid[i].id = null;
        }
        if (this.blocks.length < 20 && this.addedBlocks < this.addLimit) {
            let foundSpace = false;
            while (!foundSpace) {
                const i = Math.floor(Math.random() * this.grid.length);
                const g = this.grid[i];
                if (g && g.id === null) {
                    const block = this.createBlock(g.x, g.y, Math.floor(Math.random() * 6 + 1), Math.floor(Math.random() * 100), 0, 35, 35);
                    block.density = 0.003;
                    this.addBlock.push(block);
                    foundSpace = true;
                    this.addedBlocks++;
                }
            }
        }
    }

    onBlockAdd(block: Block) {
        const g = this.grid.find(g => g.x === block.node.position.x && g.y === block.node.position.y);
        if (g) {
            g.id = block.unique.id;
        }
    }
}

class Level79 extends Level {
    id = 79;
    name = 'Level 79';

    star2 = 4000;
    star3 = 8000;

    ballSpeed = 200;
    lives = 1;

    grid: { x: number, y: number, id: number }[] = [];
    addBlock: BlockProp[] = [];
    addedBlocks = 0;
    addLimit = 100;

    clear() {
        super.clear();
        this.grid = [];
        this.addBlock = [];
        this.addedBlocks = 0;
    }

    init() {
        this.clear();

        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const xx = Math.sin(y % Math.PI) * 5 + x * 40;
                const yy = Math.sin(x % Math.PI) * 5 + y * 40;
                const c = Math.abs(x) + Math.abs(y);
                if (c < 8) {
                    this.grid.push({ x: xx, y: yy, id: null });
                }
            }
        }

        for (let add = 0; add < 20; add++) {
            let foundSpace = false;
            while (!foundSpace) {
                const i = Math.floor(Math.random() * this.grid.length);
                const g = this.grid[i];
                if (g && g.id === null) {
                    if (!this.blockProps.find(b => b.x === g.x && b.y === g.y)) {
                        this.blockProps.push(this.createBlock(g.x, g.y, 3, Math.floor(Math.random() * 100), g.x % Math.PI, 30, 30));
                        foundSpace = true;
                    }
                }
            }
        }

        cc.systemEvent.on('levelBlockDestroy', this.onBlockDestroy, this);
        cc.systemEvent.on('levelBlockAdd', this.onBlockAdd, this);
        this.events.push('levelBlockDestroy', 'levelBlockAdd');
    }

    update(dt: number): BlockProp {
        if (this.addBlock.length > 0) {
            return this.addBlock.slice(0, 1)[0];
        }
        return null;
    }

    onBlockDestroy(id: number) {
        const i = this.grid.findIndex(b => b.id === id);
        if (i >= 0) {
            this.grid[i].id = null;
        }
        if (this.blocks.length < 20 && this.addedBlocks < this.addLimit) {
            let foundSpace = false;
            while (!foundSpace) {
                const i = Math.floor(Math.random() * this.grid.length);
                const g = this.grid[i];
                if (g && g.id === null) {
                    const block = this.createBlock(g.x, g.y, Math.floor(Math.random() * 6 + 1), Math.floor(Math.random() * 100), g.x % Math.PI, 30, 30);
                    block.density = 0.003;
                    this.addBlock.push(block);
                    foundSpace = true;
                    this.addedBlocks++;
                }
            }
        }
    }

    onBlockAdd(block: Block) {
        const g = this.grid.find(g => g.x === block.node.position.x && g.y === block.node.position.y);
        if (g) {
            g.id = block.unique.id;
        }
    }
}

class Level80 extends Level {
    id = 80;
    name = 'Level 80';

    star2 = 5000;
    star3 = 8000;

    lives = 1;
    ballSpeed = 200;

    grid: { x: number, y: number, id: number }[] = [];
    addBlock: BlockProp[] = [];
    addedBlocks = 0;
    addLimit = 70;

    clear() {
        this.addedBlocks = 0;
        this.grid = [];
        this.addBlock = [];
    }

    init() {
        this.clear();
        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c < 8) {
                    const xx = Math.cos(x % Math.PI) * 10 + x * 40;
                    const yy = Math.sin(x % Math.PI) * 10 + y * 40;
                    this.grid.push({ x: xx, y: yy, id: null });
                }
            }
        }
        for (let i = 0; i < 20; i++) {
            let foundSpace = false;
            while (!foundSpace) {
                const index = Math.floor(Math.random() * this.grid.length);
                const g = this.grid[index];
                const b = this.blockProps.find(b => b.x === g.x && b.y === g.y);
                if (!b) {
                    foundSpace = true;
                    const block = this.createBlock(g.x, g.y, Math.round((Math.abs(g.x) + Math.abs(g.y)) % 5), Math.floor(Math.random() * 100), 0, 35, 35);
                    block.density = 0.003;
                    this.blockProps.push(block);
                }
            }
        }

        cc.systemEvent.on('levelBlockDestroy', this.onBlockDestroy, this);
        cc.systemEvent.on('levelBlockAdd', this.onBlockAdd, this);
        this.events.push('levelBlockDestroy', 'levelBlockAdd');
    }

    update(dt: number): BlockProp {
        if (this.addBlock.length > 0 ) {
            return this.addBlock.splice(0, 1)[0];
        }
        return null;
    }

    onBlockDestroy(id: number) {
        const g = this.grid.find(g => g.id === id);
        if (g) {
            g.id = null;
        }

        let foundSpace = false;
        while (!foundSpace && this.addedBlocks < this.addLimit) {
            const gi = this.grid[Math.floor(Math.random() * this.grid.length)];
            if (gi.id === null) {
                foundSpace = true;
                this.addedBlocks++;
                const block = this.createBlock(gi.x, gi.y, Math.round((Math.abs(gi.x) + Math.abs(gi.y)) % 5), Math.floor(Math.random() * 100), gi.x, 35, 35);
                block.density = 0.003;
                this.addBlock.push(block);
            }
        }
    }
    
    onBlockAdd(block: Block) {
        const g = this.grid.find(a => a.x === block.node.position.x && a.y === block.node.position.y);
        if (g) {
            g.id = block.unique.id;
        }
    }
}

class Level81 extends Level {
    id = 81;
    name = 'Level 81';

    star2 = 1500;
    star3 = 3000;

    lives = 1;
    ballSpeed = 200;

    grid: { x: number, y: number, id: number }[] = [];
    gridWall: { x: number, y: number, occupied: boolean }[] = []
    addBlock: BlockProp[] = [];
    addedBlocks = 0;
    addLimit = 40;

    clear() {
        this.addedBlocks = 0;
        this.grid = [];
        this.addBlock = [];
        this.gridWall = [];
    }

    init() {
        this.clear();
        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c < 8) {
                    const xx = Math.cos(x % Math.PI) * 10 + x * 40;
                    const yy = Math.sin(x % Math.PI) * 10 + y * 40;
                    this.grid.push({ x: xx, y: yy, id: null });
                    this.gridWall.push({ x: xx, y: yy, occupied: false });
                }
            }
        }
        for (let i = 0; i < 20; i++) {
            let foundSpace = false;
            while (!foundSpace) {
                const index = Math.floor(Math.random() * this.grid.length);
                const g = this.grid[index];
                const b = this.blockProps.find(b => b.x === g.x && b.y === g.y);
                if (!b) {
                    foundSpace = true;
                    const block = this.createBlock(g.x, g.y, Math.round((Math.abs(g.x) + Math.abs(g.y)) % 5), Math.floor(Math.random() * 100), g.x, 35, 35);
                    block.density = 0.003;
                    this.blockProps.push(block);
                }
            }
        }

        cc.systemEvent.on('levelBlockDestroy', this.onBlockDestroy, this);
        cc.systemEvent.on('levelBlockAdd', this.onBlockAdd, this);
        this.events.push('levelBlockDestroy', 'levelBlockAdd');
    }

    update(dt: number): BlockProp {
        if (this.addBlock.length > 0 ) {
            return this.addBlock.splice(0, 1)[0];
        }
        return null;
    }

    onBlockDestroy(id: number) {
        const g = this.grid.find(g => g.id === id);
        if (g) {
            g.id = null;
        }

        let foundSpace = false;
        while (!foundSpace && this.addedBlocks < this.addLimit) {
            const gi = this.grid[Math.floor(Math.random() * this.grid.length)];
            if (gi.id === null) {
                foundSpace = true;
                this.addedBlocks++;
                const block = this.createBlock(gi.x, gi.y, Math.round((Math.abs(gi.x) + Math.abs(gi.y)) % 5), Math.floor(Math.random() * 100), gi.x, 35, 35);
                block.density = 0.003;
                this.addBlock.push(block);
            }
        }
        foundSpace = false;
        while (!foundSpace && this.addedBlocks % 2 === 1) {
            const index = Math.floor(Math.random() * this.grid.length)
            const gi = this.grid[index];
            if (gi.id === null && this.gridWall[index].occupied === false) {
                foundSpace = true;
                this.gridWall[index].occupied = true;
                cc.systemEvent.emit('levelWallAdd', this.createCircleWall(4, gi.x, gi.y));
            }
        }
    }
    
    onBlockAdd(block: Block) {
        const g = this.grid.find(a => a.x === block.node.position.x && a.y === block.node.position.y);
        if (g) {
            g.id = block.unique.id;
        }
    }
}

class Level82 extends Level {
    id = 82;
    name = 'Level 82';

    star2 = 350;
    star3 = 430;

    init() {
        this.clear();
        const radius = 190;
        const points: cc.Vec2[] = [];

        for (let t = 0; t <= 3.141; t += 0.157) {
            points.push(cc.v2(radius * Math.cos(t), radius * Math.sin(t)));
        }
        for (let t = 3.14; t >= -0.01; t -= 0.157) {
            points.push(cc.v2((radius + 12) * Math.cos(t), (radius + 12) * Math.sin(t)));
        }
        this.wallProps.push(this.createWall(points));;

        for (let x = -1; x < 2; x++) {
            this.blockProps.push(this.createBlock(x * 50, 10, 1, Math.floor(Math.random() * 20)));
        }

        for (let t = 0.628; t <= 3.14 - 0.628; t += 0.314) {
            const radius = 230;
            this.blockProps.push(this.createBlock(radius * Math.cos(t), radius * Math.sin(t), 3, -1, t / 3.14 * 180, 40, 40));
        }
    }
}

class Level83 extends Level {
    id = 83;
    name = 'Level 83';

    star2 = 300;
    star3 = 500;

    init() {
        this.clear();
        const radius = 190;
        const points: cc.Vec2[] = [];

        for (let t = 0; t <= 3.141; t += 0.157) {
            points.push(cc.v2(radius * Math.cos(t), radius * Math.sin(t)));
        }
        points.push(cc.v2(240 * Math.cos(3.14), 240 * Math.sin(3.14)));
        points.push(cc.v2(240 * Math.cos(3), 240 * Math.sin(3)));

        for (let t = 3; t >= -0.01; t -= 0.157) {
            points.push(cc.v2((radius + 12) * Math.cos(t), (radius + 12) * Math.sin(t)));
        }
        this.wallProps.push(this.createWall(points));;

        for (let x = -1; x < 2; x++) {
            this.blockProps.push(this.createBlock(x * 50, 10, 1, Math.floor(Math.random() * 20)));
        }

        for (let t = 0.628; t <= 3.14 - 0.628; t += 0.314) {
            const radius = 230;
            this.blockProps.push(this.createBlock(radius * Math.cos(t), radius * Math.sin(t), 3, -1, t / 3.14 * 180, 40, 40));
        }
    }
}

class Level84 extends Level {
    id = 84;
    name = 'Level 84';

    lives = 1;
    ballSpeed = 200;

    star2 = 220;
    star3 = 270;

    init() {
        this.clear();
        let r = 200;
        const points: cc.Vec2[] = [];
        const pi = Math.PI / 20;
        for (let t = 0; t < Math.PI + 0.01; t += pi) {
            points.push(cc.v2(r * Math.cos(t), (r - 30) * Math.sin(t)));
        }
        r = 180;
        for (let t = Math.PI; t >= 0 - 0.01; t -= pi) {
            points.push(cc.v2(r * Math.cos(t), (r - 30) * Math.sin(t)));
        }
        this.wallProps.push(this.createWall(points));
        
        const points2: cc.Vec2[] = [];
        r = 100;
        const p = Math.PI / 20;
        for (let t = 2 * p; t <= Math.PI - 2 * p + 0.01; t += p) {
            points2.push(cc.v2(r * Math.cos(t), r * Math.sin(t)));
        }
        r = 80;
        for (let t = Math.PI - 2 * p; t >= 2 * p - 0.01; t -= p) {
            points2.push(cc.v2(r * Math.cos(t), r * Math.sin(t)));
        }
        this.wallProps.push(this.createWall(points2));

        this.blockProps.push(this.createBlock(0, 0, 6));
        this.blockProps.push(this.createBlock(0, 200, 4));
        this.blockProps.push(this.createBlock(0, 140, 2));
    }
}

class Level85 extends Level {
    id = 85;
    name = 'Level 85';

    star2 = 8000;
    star3 = 10000;

    lives = 1;
    ballSpeed = 200;

    init() {
        this.clear();
        for (let x = -6; x < 7; x++) {
            for (let y = -5; y < 6; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c < 11) {
                    const block = this.createBlock(x * 30, y * 30, Math.round(c / 2), Math.floor(Math.random() * 100), 0, 25, 25);
                    block.density = 0.003;
                    this.blockProps.push(block);
                }
            }
        }
    }
}

class Level86 extends Level {
    id = 86;
    name = 'Level 86';

    star2 = 2000;
    star3 = 5000;

    lives = 1;
    ballSpeed = 200;

    init() {
        this.clear();
        for (let x = -6; x < 7; x++) {
            for (let y = -5; y < 6; y++) {
                const c = Math.abs(x) + Math.abs(y);
                if (c < 11 && c % 2 === 1) {
                    const block = this.createBlock(x * 30, y * 30, 6 - Math.round(c / 2), Math.floor(Math.random() * 100), 0, 25, 25);
                    block.density = 0.003;
                    this.blockProps.push(block);
                }
            }
        }
    }
}

class Level87 extends Level {
    id = 87;
    name = 'Level 87';

    star2 = 4000;
    star3 = 5500;

    lives = 1;
    ballSpeed = 200;

    init() {
        this.clear();
        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const block = this.createBlock(x * 35, y * 35, 6, Math.floor(Math.random() * 100), 25, 30, 30);
                block.density = 0.003;
                this.blockProps.push(block);
            }
        }
    }
}

class Level88 extends Level {
    id = 88;
    name = 'Level 88';

    lives = 2;
    ballSpeed = 175;

    star2 = 300;
    star3 = 350;

    init() {
        this.clear();
        const points = [cc.v2(10, 300), cc.v2(-10, 300), cc.v2(-10, 240), cc.v2(10, 240)];
        this.wallProps.push(this.createWall(points));
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                if (Math.abs(x) + Math.abs(y) % 2 === 1) {
                    this.blockProps.push(this.createBlock(x * 50, y * 50, 3));
                }
            }
        }
    }
}

class Level89 extends Level {
    id = 89;
    name = 'Level 89';

    lives = 1;
    ballSpeed = 165;

    star2 = 400;
    star3 = 500;

    init() {
        this.clear();
        const r1 = 180;
        const r2 = 100;
        let outer = false;
        const points: cc.Vec2[] = [];
        for (let t = Math.PI / 20; t < Math.PI * 2; t += Math.PI / 10) {
            if (outer) {
                points.push(cc.v2(r1 * Math.cos(t), r1 * Math.sin(t)));
                points.push(cc.v2(r2 * Math.cos(t), r2 * Math.sin(t)));
            } else {
                points.push(cc.v2(r2 * Math.cos(t), r2 * Math.sin(t)));
                points.push(cc.v2(r1 * Math.cos(t), r1 * Math.sin(t)));
            }
            outer = !outer;
        }
        this.wallProps.push(this.createWall(points));
        for (let t =  2 * Math.PI / 10; t < Math.PI * 2 + Math.PI / 20; t += Math.PI / 5) {
            this.blockProps.push(this.createBlock(130 * Math.cos(t), 130 * Math.sin(t), 3, Math.floor(Math.random() * 100), 180 * t / Math.PI , 30, 30));
        }
    }
}

class Level90 extends Level {
    id = 90;
    name = 'Level 90';

    star2 = 3600;
    star3 = 6000;

    lives = 1;
    ballSpeed = 200;
    ballSize = 1.2;

    grid: { x: number, y: number, id: number }[] = [];
    addBlock: BlockProp[] = [];
    addedBlocks = 0;
    addLimit = 100;

    clear() {
        super.clear();
        this.addedBlocks = 0;
        this.grid = [];
        this.addBlock = [];
    }

    init() {
        this.clear();
        for (let x = -5; x < 6; x++) {
            for (let y = -5; y < 6; y++) {
                const xx = Math.sin(y) * 10 + x * 35;
                const yy = Math.cos(x) * 10 + y * 35;
                const c = Math.abs(x) + Math.abs(y);
                if (c % 3 !== 1 && c < 9) {
                    this.grid.push({ x: xx, y: yy, id: null });
                }
            }
        }

        for (let add = 0; add < 25; add++) {
            let foundSpace = false;
            while (!foundSpace) {
                const i = Math.floor(Math.random() * this.grid.length);
                const g = this.grid[i];
                const b = this.blockProps.find(b => b.x === g.x && b.y === g.y);
                if (!b) {
                    foundSpace = true;
                    this.blockProps.push(this.createBlock(g.x, g.y, Math.round((g.x + g.y) % 5), Math.floor(Math.random() * 100), 0, 30, 30));
                }
            }
        }

        this.events.push('levelBlockDestroy', 'levelBlockAdd');
        cc.systemEvent.on('levelBlockDestroy', this.onBlockDestroy, this);
        cc.systemEvent.on('levelBlockAdd', this.onBlockAdd, this);
    }

    update(dt: number): BlockProp {
        if (this.addBlock.length > 0) {
            return this.addBlock.splice(0, 1)[0];
        }
        return null;
    }

    onBlockAdd(block: Block) {
        const p = block.node.position;
        const b = this.grid.find(g => g.x === p.x && g.y === p.y);
        if (b) {
            b.id = block.unique.id;
        }
    }

    onBlockDestroy(id: number) {
        const gri = this.grid.find(g => g.id === id);
        if (gri) {
            gri.id = null;
        }

        let foundSpace = false;
        while(!foundSpace && this.addedBlocks < this.addLimit) {
            const i = Math.floor(Math.random() * this.grid.length);
            const g = this.grid[i];
            if (g.id === null) {
                foundSpace = true;
                this.addedBlocks++;
                this.addBlock.push(this.createBlock(g.x, g.y, Math.round((g.x + g.y) % 5), Math.floor(Math.random() * 200), 0, 30, 30));
            }
        }
        this.ballSpeed += 0.3;
        cc.systemEvent.emit('levelSpeedUpdate', this.ballSpeed);
    }
}

class Level91 extends Level {
    id = 91;
    name = 'Level 91';

    star2 = 180;
    star3 = 230;

    lives = 1;
    ballSpeed = 200;

    init() {
        this.clear();
        const points = [cc.v2(0, -100), cc.v2(10, -100), cc.v2(0, 100), cc.v2(-10, 100)];
        const points2 = [cc.v2(0, -100), cc.v2(-10, -100), cc.v2(0, 100), cc.v2(10, 100)];
        const points3 = [cc.v2(-5, -100), cc.v2(5, -100), cc.v2(5, 100), cc.v2(-5, 100)];
        this.wallProps.push(this.createWall(points, -150, 0));
        this.wallProps.push(this.createWall(points2, -75, 0));
        this.wallProps.push(this.createWall(points3, 0, 0));
        this.wallProps.push(this.createWall(points2, 75, 0));
        this.wallProps.push(this.createWall(points, 150, 0));
        this.blockProps.push(this.createBlock(110, 0, 4));
        this.blockProps.push(this.createBlock(35, 0, 5));
        this.blockProps.push(this.createBlock(-35, 0, 5));
        this.blockProps.push(this.createBlock(-110, 0, 4));
    }
}

class Level92 extends Level {
    id = 92;
    name = 'Level 92';

    star2 = 70;
    star3 = 130;

    lives = 1;
    ballSpeed = 200;

    init() {
        this.clear();
        const points = [cc.v2(-40, -100), cc.v2(-30, -100), cc.v2(-20, 90), cc.v2(20, 90), cc.v2(30, -100), cc.v2(40, -100), cc.v2(30, 100), cc.v2(-30, 100)];
        const points2 = [cc.v2(-40, 100), cc.v2(-30, 100), cc.v2(-20, -90), cc.v2(20, -90), cc.v2(30, 100), cc.v2(40, 100), cc.v2(30, -100), cc.v2(-30, -100)];
        this.wallProps.push(this.createWall(points, -75, 0));
        this.wallProps.push(this.createWall(points2, 0, 0));
        this.wallProps.push(this.createWall(points, 75, 0));
        this.blockProps.push(this.createBlock(-75, 75, 5, 0, 0, 30, 30));
        this.blockProps.push(this.createBlock(0, -75, 5, 0, 0, 30, 30));
        this.blockProps.push(this.createBlock(75, 75, 5, 0, 0, 30, 30));
    }
}

class Level93 extends Level {
    id = 93;
    name = 'Level 93';

    lives = 1;
    ballSpeed = 200;

    star2 = 200;
    star3 = 250;

    init() {
        this.clear();
        let r = 200;
        const points: cc.Vec2[] = [];
        const pi = Math.PI / 20;
        for (let t = - 3 * pi; t < Math.PI + 3 * pi+ 0.01; t += pi) {
            points.push(cc.v2(r * Math.cos(t), (r - 30) * Math.sin(t)));
        }
        r = 180;
        for (let t = Math.PI + 3 * pi; t >= 0 - 3 * pi - 0.01; t -= pi) {
            points.push(cc.v2(r * Math.cos(t), (r - 30) * Math.sin(t)));
        }
        this.wallProps.push(this.createWall(points));
        
        const points2: cc.Vec2[] = [];
        r = 100;
        const p = Math.PI / 20;
        for (let t = 2 * p; t <= Math.PI - 2 * p + 0.01; t += p) {
            points2.push(cc.v2(r * Math.cos(t), r * Math.sin(t)));
        }
        r = 80;
        for (let t = Math.PI - 2 * p; t >= 2 * p - 0.01; t -= p) {
            points2.push(cc.v2(r * Math.cos(t), r * Math.sin(t)));
        }
        this.wallProps.push(this.createWall(points2));

        this.blockProps.push(this.createBlock(0, 0, 6));
        this.blockProps.push(this.createBlock(0, 200, 4));
        this.blockProps.push(this.createBlock(0, 140, 3));
    }
}

class Level94 extends Level {
    id = 94;
    name = 'Level 94';

    star2 = 3000;
    star3 = 7000;

    lives = 2;
    ballSpeed = 200;

    grid: { x: number, y: number, id: number }[] = [];
    addBlock: BlockProp[] = [];
    addedBlocks = 0;
    addLimit = 60;

    clear() {
        super.clear();
        this.grid = [];
        this.addBlock = [];
        this.addedBlocks = 0;
    }

    init() {
        this.clear();

        for (let x = -4; x < 5; x++) {
            for (let y = -4; y < 5; y++) {
                const xx = Math.sin(y % Math.PI) * 5 + x * 40;
                const yy = Math.sin(x % Math.PI) * 5 + y * 40;
                const c = Math.abs(x) + Math.abs(y);
                if (c < 8 && c % 4 !== 1) {
                    this.grid.push({ x: xx, y: yy, id: null });
                } else {
                    if (c % 4 === 1) {
                        this.wallProps.push(this.createCircleWall(15, xx, yy));
                    }
                }
            }
        }

        for (let add = 0; add < 20; add++) {
            let foundSpace = false;
            while (!foundSpace) {
                const i = Math.floor(Math.random() * this.grid.length);
                const g = this.grid[i];
                if (g && g.id === null) {
                    if (!this.blockProps.find(b => b.x === g.x && b.y === g.y)) {
                        this.blockProps.push(this.createBlock(g.x, g.y, 3, Math.floor(Math.random() * 100), g.x % Math.PI, 30, 30));
                        foundSpace = true;
                    }
                }
            }
        }

        cc.systemEvent.on('levelBlockDestroy', this.onBlockDestroy, this);
        cc.systemEvent.on('levelBlockAdd', this.onBlockAdd, this);
        this.events.push('levelBlockDestroy', 'levelBlockAdd');
    }

    update(dt: number): BlockProp {
        if (this.addBlock.length > 0) {
            return this.addBlock.splice(0, 1)[0];
        }
        return null;
    }

    onBlockDestroy(id: number) {
        const i = this.grid.findIndex(b => b.id === id);
        if (i >= 0) {
            this.grid[i].id = null;
        }
        if (this.blocks.length < 20 && this.addedBlocks < this.addLimit) {
            let foundSpace = false;
            while (!foundSpace) {
                const i = Math.floor(Math.random() * this.grid.length);
                const g = this.grid[i];
                if (g && g.id === null) {
                    const block = this.createBlock(g.x, g.y, Math.floor(Math.random() * 6 + 1), Math.floor(Math.random() * 100), g.x % Math.PI, 30, 30);
                    block.density = 0.003;
                    this.addBlock.push(block);
                    foundSpace = true;
                    this.addedBlocks++;
                }
            }
        }
    }

    onBlockAdd(block: Block) {
        const g = this.grid.find(g => g.x === block.node.position.x && g.y === block.node.position.y);
        if (g) {
            g.id = block.unique.id;
        }
    }
}

class Level98 extends Level {
    id = 98;
    name = 'Level 98';

    star2 = 320;
    star3 = 368;

    lives = 3;
    ballSpeed = 175;

    init() {
        this.clear();
        const points = [cc.v2(10, 300), cc.v2(-10, 300), cc.v2(-10, 240), cc.v2(10, 240)];
        this.wallProps.push(this.createWall(points));
        for (let x = -3; x < 4; x++) {
            for (let y = -2; y < 3; y++) {
                if (Math.abs(x) + Math.abs(y) % 2 === 1) {
                    this.blockProps.push(this.createBlock(x * 50, y * 50, 3));
                }
            }
        }

        const node = new cc.Node('extra');
        const sprite = node.addComponent(cc.Sprite);
        sprite.spriteFrame = cc.director.getScene().getChildByName('Player').getComponent('Player').sprites.atlas.getSpriteFrame('hypno');
        node.width = 40;
        node.height = 40;
        node.position = cc.v2(0, 0);
        const pcc = node.addComponent(cc.PhysicsCircleCollider);
        pcc.radius = 20;
        pcc.density = 1;
        const ep = new ExtraRepelProp();
        ep.extra = node;
        this.extraProps.push(ep);

    }
}

class Level99 extends Level {
    id = 99;
    name = 'Level 99';

    lives = 3;
    ballSpeed = 190;

    star2 = 2300;
    star3 = 3500;

    grid: { x: number, y: number, id: number }[] = [];
    addBlock: BlockProp[] = [];
    addedBlocks = 0;
    addLimit = 60;

    clear() {
        super.clear();
        this.grid = [];
        this.addBlock = [];
        this.addedBlocks = 0;
    }

    init() {
        this.clear();
        for (let x = -5; x < 6; x++) {
            for (let y = -4; y < 5; y++) {
                const xx = Math.sin(x) * 10 + x * 35;
                const yy = Math.sin(y) * 10 + y * 35;
                const c = Math.abs(x) + Math.abs(y);
                if (c % 3 === 1) {
                    this.wallProps.push(this.createCircleWall(10, xx, yy));
                } else {
                    this.grid.push({ x: xx, y: yy, id: null });
                }
            }
        }
        for (let add = 0; add < 25; add++) {
            let foundSpace = false;
            while (!foundSpace) {
                const i = Math.floor(Math.random() * this.grid.length);
                const g = this.grid[i];
                const b = this.blockProps.find(b => b.x === g.x && b.y === g.y);
                if (!b) {
                    foundSpace = true;
                    this.blockProps.push(this.createBlock(g.x, g.y, 1, Math.floor(Math.random() * 100), 0, 30, 30));
                }
            }
        }
        this.events.push('levelBlockDestroy', 'levelBlockAdd');
        cc.systemEvent.on('levelBlockDestroy', this.onBlockDestroy, this);
        cc.systemEvent.on('levelBlockAdd', this.onBlockAdd, this);
    }

    update(dt: number): BlockProp {
        if (this.addBlock.length > 0) {
            return this.addBlock.splice(0, 1)[0];
        }
        return null;
    }

    onBlockDestroy(id: number) {
        const gi = this.grid.find(b => b.id === id);
        if (gi) {
            gi.id = null;
        }
        if (this.addedBlocks < this.addLimit) {
            let foundSpace = false;
            while (!foundSpace) {
                const i = Math.floor(Math.random() * this.grid.length);
                const g = this.grid[i];

                if (g.id === null) {
                    foundSpace = true;
                    this.addBlock.push(this.createBlock(g.x, g.y, 1, Math.floor(Math.random() * 100), 0, 30, 30));
                    this.addedBlocks++;
                }
            }
        }
    }

    onBlockAdd(block: Block) {
        const g = this.grid.find(g => g.x === block.node.position.x && g.y === block.node.position.y);
        if (g) {
            g.id = block.unique.id;
        }
    }
}

class ArcadeLevel extends Level {
    id = 0;
    name = 'Arcade';

    star1 = 8000;
    star2 = 12000;
    star3 = 24000;

    completed = true;

    grid: { x: number, y: number, blockId: number }[] = [];
    addBlocks: BlockProp[] = [];

    clear() {
        super.clear();
        this.grid = [];
        this.addBlocks = [];
        this.ballSpeed = 150;
    }

    init() {
        this.clear();

        let i = 0;
        for (let x = 0; x < 6; x++) {
            for (let y = 0; y < 6; y++) {
                const dx = -125 + x * 50;
                const dy = -125 + y * 50;
                this.grid.push({ x: dx, y: dy, blockId: null });
                const bp = this.createBlock(dx, dy, Math.floor(Math.random() * 5 + 1));
                bp.density = 0.001;
                this.blockProps.push(bp);
            }
        }

        this.events.push('levelBlockDestroy', 'levelBlockAdd');
        cc.systemEvent.on('levelBlockDestroy', this.onBlockDestroy, this);
        cc.systemEvent.on('levelBlockAdd', this.onBlockAdd, this);
    }

    update(dt: number): BlockProp {
        if (this.addBlocks.length > 0) {
            return this.addBlocks.splice(0, 1)[0];
        }
        return null;
    }

    onBlockDestroy(id: number) {
        const b = this.grid.find(b => b.blockId === id);
        if (b) {
            b.blockId = null;
        }

        if (this.blocks.length < 12) {
            let foundSpace = false;
            while (!foundSpace) {
                const i = Math.floor(Math.random() * this.grid.length);
                if (this.grid[i].blockId === null) {
                    foundSpace = true;
                    const c = Math.floor(Math.random() * 6 + 1);
                    const bp = this.createBlock(this.grid[i].x, this.grid[i].y, c, Math.floor(Math.random() * 30));
                    bp.density = 0.001;
                    this.addBlocks.push(bp);
                }
            }

            this.ballSpeed += 0.5;
            cc.systemEvent.emit('levelSpeedUpdate', this.ballSpeed);
        }
    }
    
    onBlockAdd(block: Block) {
        this.grid.find(g => g.x === Math.round(block.node.position.x) && g.y === Math.round(block.node.position.y)).blockId = block.unique.id;
    }
}

class DebugLevel extends Level {
    id = 9999;
    name = 'Debug';

    star2 = 400;
    star3 = 500;

    init() {
        this.clear();
        const r1 = 180;
        const r2 = 100;
        let outer = false;
        const points: cc.Vec2[] = [];
        for (let t = Math.PI / 20; t < Math.PI * 2; t += Math.PI / 10) {
            if (outer) {
                points.push(cc.v2(r1 * Math.cos(t), r1 * Math.sin(t)));
                points.push(cc.v2(r2 * Math.cos(t), r2 * Math.sin(t)));
            } else {
                points.push(cc.v2(r2 * Math.cos(t), r2 * Math.sin(t)));
                points.push(cc.v2(r1 * Math.cos(t), r1 * Math.sin(t)));
            }
            outer = !outer;
        }
        this.wallProps.push(this.createWall(points));
        for (let t =  2 * Math.PI / 10; t < Math.PI * 2 + Math.PI / 20; t += Math.PI / 5) {
            this.blockProps.push(this.createBlock(140 * Math.cos(t), 140 * Math.sin(t), 3, Math.floor(Math.random() * 100), 180 * t / Math.PI , 30, 30));
        }
    }
}

export const Levels: Level[] = [
    new ArcadeLevel(),
    new DebugLevel(),
    new Level1(),
    new Level2(),
    new Level3(),
    new Level4(),
    new Level5(),
    new Level6(),
    new Level7(),
    new Level8(),
    new Level9(),
    new Level10(),
    new Level11(),
    new Level12(),
    new Level13(),
    new Level14(),
    new Level15(),
    new Level16(),
    new Level17(),
    new Level18(),
    new Level19(),
    new Level20(),
    new Level21(),
    new Level22(),
    new Level23(),
    new Level24(),
    new Level25(),
    new Level26(),
    new Level27(),
    new Level28(),
    new Level29(),
    new Level30(),
    new Level31(),
    new Level32(),
    new Level33(),
    new Level34(),
    new Level35(),
    new Level36(),
    new Level37(),
    new Level38(),
    new Level39(),
    new Level40(),
    new Level41(),
    new Level42(),
    new Level43(),
    new Level44(),
    new Level45(),
    new Level46(),
    new Level47(),
    new Level48(),
    new Level49(),
    new Level50(),
    new Level51(),
    new Level52(),
    new Level53(),
    new Level54(),
    new Level55(),
    new Level56(),
    new Level57(),
    new Level58(),
    new Level59(),
    new Level60(),
    new Level61(),
    new Level62(),
    new Level63(),
    new Level64(),
    new Level65(),
    new Level66(),
    new Level67(),
    new Level68(),
    new Level69(),
    new Level70(),
    new Level71(),
    new Level72(),
    new Level73(),
    new Level74(),
    new Level75(),
    new Level76(),
    new Level77(),
    new Level78(),
    new Level79(),
    new Level80(),
    new Level81(),
    new Level82(),
    new Level83(),
    new Level84(),
    new Level85(),
    new Level86(),
    new Level87(),
    new Level88(),
    new Level89(),
    new Level90(),
    new Level91(),
    new Level92(),
    new Level93(),
    new Level94(),
    new Level98(),
    new Level99()
]