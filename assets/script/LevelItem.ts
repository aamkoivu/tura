import { PlayerNode } from './Player';

const {ccclass, property} = cc._decorator;

@ccclass
export class LevelItem extends cc.Component {

    @property(cc.Label)
    id: cc.Label = null;

    @property(cc.Label)
    levelName: cc.Label = null;

    @property(cc.Sprite)
    icon: cc.Sprite = null;

    @property(cc.Label)
    highscore: cc.Label = null;

    @property(cc.Layout)
    panel: cc.Layout = null;

    @property(cc.Sprite)
    stars: cc.Sprite[] = [];

    private level = 0;
    private player: PlayerNode;

    start() {
        this.player = cc.director.getScene().getChildByName('Player').getComponent('Player');
        this.stars.forEach(star => {
            star.spriteFrame = this.player.sprites.atlas.getSpriteFrame('star')
        });
        this.icon.spriteFrame = this.player.sprites.levels.getSpriteFrame('' + this.level);
    }

    init(data: { id: number, highscore: number, name: string, stars: number }) {
        this.level = data.id;
        this.id.string = '' + data.id;
        this.highscore.string = '' + data.highscore;
        this.levelName.string = data.name;
        this.stars.forEach((star, i) => {
            if (data.stars >= i + 1) {
                star.node.scale = 0.75;
            } else {
                star.node.active = false;
            }
        })
        this.panel.node.on(cc.Node.EventType.TOUCH_END, this.onClick, this);
    }

    onClick(event: any) {
        this.panel.node.runAction(cc.spawn(cc.scaleBy(.5, 2), cc.fadeOut(1)));
        cc.systemEvent.emit('selectedLevel', this.level);
        this.panel.node.off(cc.Node.EventType.TOUCH_END, this.onClick, this);        
    }

}
