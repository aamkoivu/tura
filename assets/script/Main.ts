import { PlayerNode, Player } from './Player';

const {ccclass, property} = cc._decorator;

@ccclass
export default class Main extends cc.Component {

    @property(cc.Node)
    playerNode: cc.Node = null;

    @property(cc.Node)
    layout: cc.Node = null;

    player: PlayerNode;

    @property(cc.Layout)
    layoutExit: cc.Layout = null;

    @property(cc.Button)
    exitYes: cc.Button = null;
    @property(cc.Button)
    exitNo: cc.Button = null;

    onLoad() {
        this.player = cc.director.getScene().getChildByName('Player').getComponent('Player');
        cc.game.addPersistRootNode(this.player.node);
    }

    start() {
        

        const a = this.player.sprites.atlas;
        const lp = cc.director.getScene().getChildByName('Canvas').getChildByName('layout').getChildByName('layoutPlayer');
        lp.getChildByName('name').getComponent(cc.Label).string = this.player.player.data.name;
        lp.getChildByName('level').getComponent(cc.Label).string = this.player.player.getLevel();

        const self = this;
        this.scheduleOnce(() => {
            self.exitYes.getComponent(cc.Sprite).spriteFrame = self.player.sprites.atlas.getSpriteFrame('yes');
            self.exitNo.getComponent(cc.Sprite).spriteFrame = self.player.sprites.atlas.getSpriteFrame('no');
            self.layoutExit.getComponent(cc.Sprite).spriteFrame = self.player.sprites.atlas.getSpriteFrame('score-table')
        }, 2);

        cc.systemEvent.on(cc.SystemEvent.EventType.KEY_UP, this.onKey, this);

        cc.director.preloadScene('Game');

        this.layout.getComponent(cc.Animation).play('sidewaysIn');
        //this.node.runAction(cc.fadeIn(1));
    }

    onKey(event: any) {
        switch (event.keyCode) {
            case cc.macro.KEY.escape:
            case cc.macro.KEY.back:
            case cc.macro.KEY.backspace:
                this.layoutExit.node.opacity = 0;
                this.layoutExit.node.active = true;
                this.layoutExit.node.runAction(cc.fadeIn(0.5));
        }
    }

    onNo() {
        this.layoutExit.node.runAction(cc.fadeOut(0.5));
        const self = this;
        this.scheduleOnce(() => self.layoutExit.node.active = false, 0.5);
    }

    onYes() {
        this.player.player.save();
        this.node.runAction(cc.fadeOut(1));
        this.scheduleOnce(() => cc.game.end(), 1);
    }

    settings() {
        this.layout.getComponent(cc.Animation).play('sidewaysOut');
        this.scheduleOnce(() => cc.director.loadScene('Settings'), 1);
    }

    debugLevel() {
        this.player = cc.director.getScene().getChildByName('Player').getComponent('Player');
        this.player.playMode = 0;
        this.layout.getComponent(cc.Animation).play('sidewaysOut')
        this.scheduleOnce(() => cc.director.loadScene('Game'), 1);
    }

    arcadeMode() {
        this.player = cc.director.getScene().getChildByName('Player').getComponent('Player');
        this.player.playMode = 1;
        this.layout.runAction(cc.moveBy(0.25, cc.v2(-960, 0)));
        this.layout.getComponent(cc.Animation).play('sidewaysOut')
        this.scheduleOnce(() => cc.director.loadScene('Game'), 1);
    }

    levelsMode() {
        this.player = cc.director.getScene().getChildByName('Player').getComponent('Player');
        this.player.playMode = 2;
        this.layout.getComponent(cc.Animation).play('sidewaysOut')
        this.scheduleOnce(() => cc.director.loadScene('Levels'), 1);
    }
}
