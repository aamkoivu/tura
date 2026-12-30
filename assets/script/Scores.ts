import { PlayerNode, Achievement, Achievements } from './Player';
import { Level, Levels } from './Levels'
const {ccclass, property} = cc._decorator;

@ccclass
export default class Scores extends cc.Component {

    @property(cc.Label)
    score: cc.Label = null;

    @property(cc.Label)
    hits: cc.Label = null;

    @property(cc.Label)
    blocks: cc.Label = null;

    @property(cc.Label)
    hitRatio: cc.Label = null;

    @property(cc.Label)
    time: cc.Label = null;

    @property(cc.Label)
    total: cc.Label = null;

    @property(cc.Label)
    bonuses: cc.Label = null;

    @property(cc.Label)
    level: cc.Label = null;

    @property(cc.Node)
    layout: cc.Node = null;

    @property(cc.Layout)
    layoutLevel: cc.Layout = null;
    @property(cc.Layout)
    layoutScore: cc.Layout = null;
    @property(cc.Layout)
    layoutTotal: cc.Layout = null;
    @property(cc.Layout)
    notification: cc.Layout = null;

    @property(cc.Label)
    highscore: cc.Label = null;

    @property(cc.Label)
    calcBonus: cc.Label = null;
    @property(cc.Label)
    calcHitRatio: cc.Label = null;
    @property(cc.Label)
    calcTime: cc.Label = null;

    @property(cc.Sprite)
    arrows: cc.Sprite[] = [];

    @property(cc.Button)
    buttonMain: cc.Button = null;

    @property(cc.Button)
    buttonRetry: cc.Button = null;

    @property(cc.Node)
    achievementLayout: cc.Prefab = null;
    
    @property(cc.Sprite)
    stars: cc.Sprite[] = [];

    private player: PlayerNode = null;

    onLoad() {}

    start () {
        // Get data from persistent player node
        this.player = cc.director.getScene().getChildByName('Player').getComponent('Player');

        const a = this.player.sprites.atlas;
        this.arrows.forEach(arrow => arrow.spriteFrame = a.getSpriteFrame('arrow-right'));
        this.buttonMain.getComponent(cc.Sprite).spriteFrame = a.getSpriteFrame('back');
        this.buttonRetry.getComponent(cc.Sprite).spriteFrame = a.getSpriteFrame('retry');
        this.layoutLevel.getComponent(cc.Sprite).spriteFrame = a.getSpriteFrame('level-table');
        this.layoutScore.getComponent(cc.Sprite).spriteFrame = a.getSpriteFrame('score-table');
        this.layoutTotal.getComponent(cc.Sprite).spriteFrame = a.getSpriteFrame('total-table');
        this.notification.getComponent(cc.Sprite).spriteFrame = a.getSpriteFrame('notification-table');

        const l = this.player.lastLevel;

        if (l.levelId > 0) {
            cc.director.preloadScene('Levels');
            if (l.completed) {
                this.buttonRetry.node.active = false;
            }
        } else {
            cc.director.preloadScene('Main');
        }

        // timeout for preventing accidental escapes
        setTimeout(() => cc.systemEvent.on(cc.SystemEvent.EventType.KEY_UP, this.onKey, this), 500);

        // make sure the levels name fits into reserved space
        this.level.string = l.level;
        if (l.level.length > 3) {
            this.level.fontSize = 42;
        }

        // update labels with data
        this.score.string = '' + l.score;
        this.hits.string = '' + l.hits;
        this.hitRatio.string = '' + (Math.round(l.hitRatio * 1000) / 10) + '%';
        this.blocks.string = '' + l.blocks;
        this.bonuses.string = '' + l.bonuses;

        const minutes = Math.floor(l.time / 60);
        const seconds = Math.floor(l.time - minutes * 60);
        this.time.string = minutes + 'min ' + seconds + 's';

        // calculate and show total score
        let timebonus =  Math.round(300 - l.time);
        if (timebonus < 0) {
            timebonus = 0;
        }
        let hitRatio = Math.round(l.hitRatio * 100);
        if (!l.completed) {
            timebonus = 0;
            hitRatio = 0;
        }
        this.calcBonus.string = '' + (l.bonuses * 100);
        this.calcHitRatio.string = '' + hitRatio;
        this.calcTime.string = '' + timebonus;

        let total = Math.round(l.score + l.bonuses * 100 + hitRatio + timebonus);
        this.total.string = '' + total;

        const stars = Levels.find(level => level.id === l.levelId).getStars(total, l.completed);
        this.stars.forEach((star, index) => {
            star.spriteFrame = this.player.sprites.atlas.getSpriteFrame('star');
            if (stars > index) {
                star.node.scale = 0;
                star.node.runAction(cc.spawn(cc.sequence(cc.scaleTo(1, 1.1), cc.scaleTo(0.2, 0.9), cc.scaleTo(0.2, 1)), cc.rotateBy(300, 20000)));
            } else {
                star.node.active = false;
            }
        });

        // Add extra points to cumulated achievement points
        this.player.player.data.achievementData.points += Math.round(l.bonuses * 100 + hitRatio + timebonus);
        this.checkAchievements();


        // Highscores
        const levelData = this.player.player.data.levels.find(level => level.level === l.levelId);
        if (levelData) { // old scores found
            // show highest score
            this.highscore.string = '' + levelData.score;
            
            // level completed and highest score
            if (l.completed && total > levelData.score) {
                this.highscore.string = '' + total;
                this.notification.node.active = true;
            }
            // level completed and same score, faster time
            if (l.completed && total === levelData.score && l.time < levelData.time) {
                this.notification.node.getChildByName('label').getComponent(cc.Label).string = 'Fastest time';
                this.notification.node.active = true;
            }
            // Not completed but highest score
            if (!l.completed && total > levelData.score) {
                this.highscore.string = '' + total;
                this.notification.node.active  = true;
            }
            
            // Save data
            this.player.saveLevel(l.levelId, l.completed, total, l.time);

        } else { // no old scores
            this.notification.node.active = true;
            // if level completed save scores and show new highscore
            if (l.completed) {
                this.player.saveLevel(l.levelId, l.completed, total, l.time);
                this.notification.node.active = true;
                this.highscore.string = '' + total;
            } else {
                // level not completed, don't save time
                this.player.saveLevel(l.levelId, l.completed, total, Number.MAX_SAFE_INTEGER);
                this.notification.node.active = true;
                this.highscore.string = '' + total;
            }
        }
        // Save data
        this.player.player.save();

        // Animation
        this.layout.getComponent(cc.Animation).play('sidewaysIn');
    }

    onKey(event: any) {
        switch(event.keyCode) {
            case cc.macro.KEY.escape:
            case cc.macro.KEY.back:
            case cc.macro.KEY.backspace:
                this.onMenu();
                break;
        }
    }

    onMenu() {
        this.layout.getComponent(cc.Animation).play('sidewaysOut');
        const main = this.player.lastLevel.levelId > 0 ? false : true;
        this.scheduleOnce(() => {
            if (main) {
                cc.director.loadScene('Main');
            } else {
                cc.director.loadScene('Levels');
            }
        }, 1);
        cc.systemEvent.off(cc.SystemEvent.EventType.KEY_UP, this.onKey, this);
    }

    onRetry() {
        this.layout.getComponent(cc.Animation).play('sidewaysOut');
        cc.director.preloadScene('Game');
        this.scheduleOnce(() => cc.director.loadScene('Game'), 1);
        cc.systemEvent.off(cc.SystemEvent.EventType.KEY_UP, this.onKey, this);
    }

    private checkAchievements() {
        const ad = this.player.player.data.achievementData;
        const achievements: number[] = [];

        const score = this.player.achievements.getNextScore(this.player.player.data.achievements);
        if (score && score.score <= ad.points) {
            achievements.push(score.id);
        }

        const klass = this.player.achievements.getNextClass(this.player.player.data.achievements);
        if (klass && klass.score <= ad.points && ad.points / ad.balls >= klass.scoreRatio) {
            achievements.push(klass.id);
        }

        if (achievements.length > 0) {
            this.showAchievements(achievements);
        }
    }

    private showAchievements(achievementId: number[]) {
        achievementId.forEach((id, index) => {
            const achievement = this.player.achievements.get(id);
            const al = cc.instantiate(this.achievementLayout);
            cc.director.getScene().addChild(al);
            al.getChildByName('icon').getComponent(cc.Sprite).spriteFrame = this.player.sprites.atlas.getSpriteFrame(achievement.sprite);
            al.getChildByName('name').getComponent(cc.Label).string = achievement.name;
            al.runAction(cc.sequence(cc.moveBy(1, cc.v2(0, (index + 1) * -100 - 1)), cc.delayTime(8), cc.moveBy(1, cc.v2(0, (index + 1) * 100 + 1))));
            al.getComponent(cc.Layout).scheduleOnce(() => al.destroy(), 10);
cc.log('Achievement: ' + achievement.name);
            this.player.saveAchievement(id);
        });
    }
}
