import { Levels } from "./Levels";

const {ccclass, property} = cc._decorator;

@ccclass
export class PlayerNode extends cc.Component {

    player: Player = null;

    playMode = 0;
    currentLevel = 0;

    lastLevel = {
        level: '0',
        levelId: -1,
        score: 0,
        time: 0,
        hits: 0,
        blocks: 0,
        hitRatio: 0,
        bonuses: 0,
        completed: false
    }
    sprites: {
        atlas: cc.SpriteAtlas,
        block: cc.SpriteAtlas,
        levels: cc.SpriteAtlas
    } = {
        atlas: null,
        block: null,
        levels: null
    }

    achievements: Achievements = new Achievements();

    onLoad() {
        this.player = new Player(JSON.parse(cc.sys.localStorage.getItem('userData')));
        this.name = 'PersistentPlayer';
        const self = this;
        cc.loader.loadRes('graphics/sprite', cc.SpriteAtlas, (error: Error, res: cc.SpriteAtlas) => self.sprites.atlas = res);
        cc.loader.loadRes('graphics/block', cc.SpriteAtlas, (error: Error, res: cc.SpriteAtlas) => self.sprites.block = res);
        cc.loader.loadRes('graphics/levels', cc.SpriteAtlas, (error: Error, res: cc.SpriteAtlas) => self.sprites.levels = res);
    }

    start() { }

    /**
     * Saves players new name.
     * 
     * @param name the new name of the player
     */
    playerName(name: string) {
        if (name) {
            name = name.trim();
            if (name.length < 1) {
                return;
            }
            if (name.length > 100) {
                name = name.substring(0, 100);
            }
            this.player.data.name = name;
            this.player.save();

        }
    }

    /**
     * Saves players paddle direction setting.
     * 
     * @param direction direction of paddle
     */
    playerDir(direction: boolean) {
        if (direction) {
            this.player.data.direction = direction;
            this.player.save();
        }
    }

    /**
     * Adds points to players total score and saves it.
     * 
     * @param score points to add to the total score
     */
    playerScore(score: number) {
        if (score) {
            this.player.data.score += score;
            this.player.save();
        }
    }

    /**
     * Saves a levels scores.
     * 
     * @param level number of the level
     * @param completed did the player complete the level
     * @param score scored points
     * @param time time it took in seconds
     */
    saveLevel(levelId: number, completed: boolean, score: number, time: number) {
        if (levelId !== undefined && levelId !== null && score && time) {
            const levelData = this.player.data.levels.find(l => l.level === levelId);
            const level = Levels.find(level => level.id === levelId);
            // stars
            let stars = 0;
            if (completed) {
                stars = 1;
            }
            if (score > level.star2) {
                stars = 2;
            }
            if (score > level.star3) {
                stars = 3;
            }
            if (!completed) {
                stars = 0;
            }

            // If we have old data
            if (levelData) {
                // same score than before, but faster
                if (levelData.score === score && levelData.time > time) {
                    levelData.time = time;
                }
                // new highscore
                if (levelData.score < score) {
                    levelData.score = score;
                    levelData.time = time;
                }
                levelData.tries++;
            } else {
                if (completed) {
                    this.player.data.levels.push({ level: levelId, score: score, time: time, tries: 1, completed: completed });
                } else {
                    this.player.data.levels.push({ level: levelId, score: score, time: Number.MAX_SAFE_INTEGER, tries: 1, completed: completed });
                }
            }
            this.player.save();
        }
    }

    saveAchievement(id: number) {
        const achievement = this.player.data.achievements.find(a => a.id === id);
        if (achievement) {
            achievement.done = true;
        } else {
            this.player.data.achievements.push({ id: id, done: true });
        }
        //this.player.save();
    }
}

export class AchievementData {
    balls = 0;
    blocks = 0;
    bonuses: { type: number, count: number }[] = [];
    hits = 0;
    points = 0;

    constructor() {
        for (let i = 0; i < 16; i++) {
            this.bonuses.push({ type: i, count: 0 });
        }
    }
}

export class Player {
    data: {
        id: string,
        name: string,
        direction: boolean,
        score: number,
        levels: { level: number, score: number, time: number, tries: number, completed: boolean }[]
        music: boolean,
        sound: boolean,
        effects: boolean,
        achievements: { id: number, done: boolean }[],
        achievementData: AchievementData
    };

    levelNames = [
        'rookie',
        'novice',
        'amateur',
        'pro',
        'exepert',
        'wizard'
    ];

    constructor(data: any) {
        if (data) {
            this.load(data);
        } else {
            this.createPlayer();
        }
    }

    save() {
        cc.sys.localStorage.setItem('userData', JSON.stringify(this.data));
        cc.systemEvent.emit('playerDataUpdated', this);
    }

    load(data: any) {
        if (!data) {
            data = JSON.parse(cc.sys.localStorage.getItem('userData'));
        }
        if (!data.achievementData) {
            data.achievementData = new AchievementData();
        }
        if (!data.achievements) {
            data.achievements = [];
            for (let i = 0; i < 41; i++) {
                data.achievements.push({ id: i, done: false });
            }
        }
        this.createPlayer();
        this.data = data;
    }

    getLevel(): string {
        const levels = this.data.achievements.filter(a => a.id >= 12 && a.id <= 16 && a.done);
        if (levels.length < 1) {
            return 'Rookie';
        } else {
            let max = 0;
            levels.forEach(level => {
                if (level.id > max) {
                    max = level.id;
                }
            });
            const a = new Achievements();
            return a.get(max).name;
        }
    }

    private createPlayer() {
        this.data = {
            id: '0',
            name: 'New Player',
            direction: false,
            levels: [],
            score: 0,
            music: true,
            sound: true,
            effects: true,
            achievements: [],
            achievementData: new AchievementData()
        };
        for (let i = 0; i < 41; i++) {
            this.data.achievements.push({ id: i, done: false });
        };
    }
}

export class Achievement {
    id: number;
    name: string;
    sprite: string;
}

export class AchievementScore extends Achievement {
    score: number;
}

export class AchievementClass extends Achievement {
    scoreRatio: number;
    score: number;
}

export class AchievementBlocks extends Achievement {
    blocks: number;
}

export class AchievementBalls extends Achievement {
    balls: number;
}

export class AchievementBonus extends Achievement {
    bonus: number;
    count: number;
}

export class Achievements {
    score: AchievementScore[] = [
        { id: 0, name: '10K Points', sprite: 'achievement_10k', score: 10000 },
        { id: 1, name: '100K Points', sprite: 'achievement_100k', score: 100000 },
        { id: 2, name: '200K Points', sprite: 'achievement_200k', score: 200000 },
        { id: 3, name: '300K Points', sprite: 'achievement_300k', score: 300000 },
        { id: 4, name: '400K Points', sprite: 'achievement_400k', score: 400000 },
        { id: 5, name: '500K Points', sprite: 'achievement_500k', score: 500000 },
        { id: 6, name: '600K Points', sprite: 'achievement_600k', score: 600000 },
        { id: 7, name: '700K Points', sprite: 'achievement_700k', score: 700000 },
        { id: 8, name: '800K Points', sprite: 'achievement_800k', score: 800000 },
        { id: 9, name: '900K Points', sprite: 'achievement_900k', score: 900000 },
        { id: 10, name: 'Million Points', sprite: 'achievement_1m', score: 1000000 },
        { id: 11, name: '10 Million Points', sprite: 'achievement_10m', score: 10000000 },
    ];

    class: AchievementClass[] = [
        { id: 12, name: 'Novice', sprite: 'achievement_novice', scoreRatio: 100, score: 10000, },
        { id: 13 ,name: 'Amateur', sprite: 'achievement_amateur', scoreRatio: 500, score: 101000 },
        { id: 14, name: 'Professional', sprite: 'achievement_pro', scoreRatio: 600, score: 201000 },
        { id: 15, name: 'Expert', sprite: 'achievement_expert', scoreRatio: 850, score: 250000 },
        { id: 16, name: 'Wizard', sprite: 'achievement_wizard', scoreRatio: 1200, score: 401000 }
    ];

    blocks: AchievementBlocks[] = [
        { id: 17, name: '100 Blocks Destroyed', sprite: 'achievement_block-blue', blocks: 100 },
        { id: 18, name: '1k Blocks Destroyed', sprite: 'achievement_block-blue', blocks: 1000 },
        { id: 19, name: '10k Blocks Destroyed', sprite: 'achievement_block-blue', blocks: 10000 },
        { id: 20, name: '20k Blocks Destroyed', sprite: 'achievement_block-blue', blocks: 20000 },
        { id: 21, name: '30k Blocks Destroyed', sprite: 'achievement_block-blue', blocks: 30000 },
        { id: 22, name: '40k Blocks Destroyed', sprite: 'achievement_block-blue', blocks: 40000 },
        { id: 23, name: '50k Blocks Destroyed', sprite: 'achievement_block-blue', blocks: 50000 },
        { id: 24, name: '60k Blocks Destroyed', sprite: 'achievement_block-blue', blocks: 60000 },
        { id: 25, name: '70k Blocks Destroyed', sprite: 'achievement_block-blue', blocks: 70000 },
        { id: 26, name: '80k Blocks Destroyed', sprite: 'achievement_block-blue', blocks: 80000 },
        { id: 27, name: '90k Blocks Destroyed', sprite: 'achievement_block-blue', blocks: 90000 },
        { id: 28, name: '100k Blocks Destroyed', sprite: 'achievement_block-blue', blocks: 100000 },
    ];

    balls: AchievementBalls[] = [
        { id: 29, name: '100 balls', sprite: 'achievement_ball', balls: 100 },
        { id: 30, name: '1000 balls', sprite: 'achievement_ball', balls: 1000 },
        { id: 31, name: '2000 balls', sprite: 'achievement_ball', balls: 2000 },
        { id: 32, name: '3000 balls', sprite: 'achievement_ball', balls: 3000 },
        { id: 33, name: '4000 balls', sprite: 'achievement_ball', balls: 4000 },
        { id: 34, name: '5000 balls', sprite: 'achievement_ball', balls: 5000 }
    ];

    bonus: AchievementBonus[] = [
        { id: 35, name: 'House is on fire', sprite: 'achievement_fireball', bonus: 6, count: 100 },
        { id: 36, name: 'Fastest kid on the block', sprite: 'achievement_fast', bonus: 12, count: 100 },
        { id: 37, name: 'Score muncher', sprite: 'achievement_4x', bonus: 4, count: 200 },
        { id: 38, name: 'Live forever', sprite: 'achievement_lives', bonus: 9, count: 250 }
    ]

    other: Achievement[] = [
        { id: 39, name: 'Huge balls', sprite: 'achievement_big' },
        { id: 40, name: 'Huge paddle', sprite: 'achievement_paddle' }
    ];

    list: Achievement[] = [];

    constructor() {
        this.score.forEach(s => this.list.push(s));
        this.class.forEach(c => this.list.push(c));
        this.blocks.forEach(b => this.list.push(b));
        this.balls.forEach(b => this.list.push(b));
        this.bonus.forEach(b => this.list.push(b));
        this.other.forEach(o => this.list.push(o));
    }

    get(id: number): Achievement {
        return this.list.find(a => a.id === id);
    }

    getNextScore(achievements: { id: number, done: boolean }[]): AchievementScore {
        for (let i = 0; i < this.score.length; i++) {
            if (!achievements || !achievements[this.score[i].id] || !achievements[this.score[i].id].done) {
                return this.score[i];
            }
        }
        return null;
    }

    getNextClass(achievements: { id: number, done: boolean}[]): AchievementClass {
        for (let i = 0; i < this.class.length; i++) {
            if (!achievements || !achievements[this.class[i].id] || !achievements[this.class[i].id].done) {
                return this.class[i];
            }
        }
        return null;
    }

    getNextBlocks(achievements: { id: number, done: boolean }[]): AchievementBlocks {
        for (let i = 0; i< this.blocks.length; i++) {
            if (!achievements || !achievements[this.blocks[i].id] || !achievements[this.blocks[i].id].done) {
                return this.blocks[i];
            }
        }
        return null;
    }

    getNextBalls(achievements: { id: number, done: boolean }[]): AchievementBalls {
        for (let i = 0; i < this.balls.length; i++) {
            if (!achievements || !achievements[this.balls[i].id] || !achievements[this.balls[i].id].done) {
                return this.balls[i];
            }
        }
        return null;
    }

    getNextBonuses(achievements: { id: number, done: boolean }[]): AchievementBonus[] {
        const ab: AchievementBonus[] = [];
        for (let i = 0; i < this.bonus.length; i++) {
            if (!achievements || !achievements[this.bonus[i].id] || !achievements[this.bonus[i].id].done) {
                ab.push(this.bonus[i]);
            }
        }
        return ab;
    }

    getNextOther(achievements: { id: number, done: boolean }[]): Achievement[] {
        const ao: Achievement[] = [];
        for (let i = 0; i < this.other.length; i++) {
            if (!achievements || !achievements[this.other[i].id] || !achievements[this.other[i].id].done) {
                ao.push(this.other[i]);
            }
        }
        return ao;
    }
}
