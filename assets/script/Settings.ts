import { PlayerNode } from './Player';

const {ccclass, property} = cc._decorator;

@ccclass
export default class Settings extends cc.Component {

    @property(cc.Layout)
    layout: cc.Layout = null;

    @property(cc.Sprite)
    title: cc.Sprite = null;

    @property(cc.EditBox)
    playerName: cc.EditBox = null;

    @property(cc.Sprite)
    spriteName: cc.Sprite = null;

    @property(cc.Toggle)
    music: cc.Toggle = null;

    @property(cc.Toggle)
    sound: cc.Toggle = null;

    @property(cc.Toggle)
    direction: cc.Toggle = null;

    @property(cc.Sprite)
    spriteDirection: cc.Sprite = null;

    @property(cc.Sprite)
    spriteSound: cc.Sprite = null;

    @property(cc.Sprite)
    spriteMusic: cc.Sprite = null;

    @property(cc.Toggle)
    effects: cc.Toggle = null;

    @property(cc.Sprite)
    spriteEffects: cc.Sprite = null;
    
    @property(cc.Button)
    buttonOk: cc.Label = null;
    
    player: PlayerNode = null;

    private spriteScale = 0.75;
    private clickAction = cc.sequence(cc.scaleTo(0.2, this.spriteScale + 0.1), cc.scaleTo(0.2, this.spriteScale));

    onLoad() {
        this.player = cc.director.getScene().getChildByName('Player').getComponent('Player');

        this.playerName.string = this.player.player.data.name;
        this.check(this.sound, this.player.player.data.sound);
        this.check(this.music, this.player.player.data.music);
        this.check(this.direction,  this.player.player.data.direction);
        this.check(this.effects, this.player.player.data.effects);

        this.spriteName.node.scale = this.spriteScale;
        this.spriteDirection.node.scale = this.spriteScale;
        this.spriteSound.node.scale = this.spriteScale;
        this.spriteMusic.node.scale = this.spriteScale;
        this.spriteEffects.node.scale = this.spriteScale;

        cc.director.preloadScene('Main');
    }

    start() {
        const a = this.player.sprites.atlas;
        this.title.spriteFrame = a.getSpriteFrame('settings');
        this.spriteName.spriteFrame = a.getSpriteFrame('setting_name');
        this.spriteDirection.spriteFrame = a.getSpriteFrame('setting_controls');
        this.spriteEffects.spriteFrame = a.getSpriteFrame('setting_effects');
        this.spriteMusic.spriteFrame = a.getSpriteFrame('setting_music');
        this.spriteSound.spriteFrame = a.getSpriteFrame('setting_sound');

        const setChecks = function(toggle: cc.Toggle) {
            toggle.checkMark.spriteFrame = a.getSpriteFrame('check');
            toggle.node.getChildByName('Background').getComponent(cc.Sprite).spriteFrame = a.getSpriteFrame('uncheck');
        };
        setChecks(this.direction);
        setChecks(this.sound);
        setChecks(this.music);
        setChecks(this.effects);

        this.buttonOk.getComponent(cc.Sprite).spriteFrame = a.getSpriteFrame('ok');

        this.spriteDirection.node.on(cc.Node.EventType.TOUCH_END, this.onDirection, this);
        this.spriteSound.node.on(cc.Node.EventType.TOUCH_END, this.onSound, this);
        this.spriteMusic.node.on(cc.Node.EventType.TOUCH_END, this.onMusic, this);
        this.spriteEffects.node.on(cc.Node.EventType.TOUCH_END, this.onEffects, this);

        cc.systemEvent.on(cc.SystemEvent.EventType.KEY_UP, this.onKey, this);

        this.layout.getComponent(cc.Animation).play('sidewaysIn');
    }

    destroy() {
        this.spriteDirection.node.off(cc.Node.EventType.TOUCH_END, this.onDirection, this);
        this.spriteSound.node.off(cc.Node.EventType.TOUCH_END, this.onSound, this);
        this.spriteMusic.node.off(cc.Node.EventType.TOUCH_END, this.onMusic, this);
        this.spriteEffects.node.off(cc.Node.EventType.TOUCH_END, this.onEffects, this);

        cc.systemEvent.off(cc.SystemEvent.EventType.KEY_UP, this.onKey);
        return super.destroy();
    }

    saveSettings() {
        const d = this.player.player.data;
        d.sound = this.sound.isChecked;
        d.music = this.music.isChecked;
        d.direction = this.direction.isChecked;
        d.name = this.playerName.string;
        d.effects = this.effects.isChecked;

        this.player.player.save();
    }

    exit() {
        this.saveSettings();
        this.layout.getComponent(cc.Animation).play('sidewaysOut');
        this.scheduleOnce(() => cc.director.loadScene('Main'), 1);
    }

    onKey(event: any) {
        switch(event.keyCode) {
            case cc.macro.KEY.escape:
            case cc.macro.KEY.back:
            case cc.macro.KEY.backspace:
                this.exit();
                break;
        }
    }

    onDirection() {
        this.check(this.direction, !this.direction.isChecked);
        this.spriteDirection.node.runAction(this.clickAction);
    }
    onSound() {
        this.check(this.sound, !this.sound.isChecked);
        this.spriteSound.node.runAction(this.clickAction);
    }
    onMusic() {
        this.check(this.music, !this.music.isChecked);
        this.spriteMusic.node.runAction(this.clickAction);
    }

    onEffects() {
        this.check(this.effects, !this.effects.isChecked);
        this.spriteEffects.node.runAction(this.clickAction);
    }

    private check(check: cc.Toggle, onoff: boolean) {
        if (onoff) {
            check.check();
        } else {
            check.uncheck();
        }
    }
}
