const {ccclass, property} = cc._decorator;

@ccclass
export default class Paddle extends cc.Component {

    graphics: cc.Graphics = null;

    @property
    radius = 260;

    @property
    length = 1;

    @property
    height = 8;

    @property
    baseHeight = 20;

    onLoad() {
        this.createPaddle(1);
        cc.systemEvent.on('paddleSize', this.paddleSize, this);
    }

    start() {
        this.node.angle = -120;
    }

    destroy() {
        cc.systemEvent.off('paddleSize', this.paddleSize, this);
        return super.destroy();
    }

    paddleSize(size: number) {
        let newSize = this.length + size;
        if (size === 0) {
            newSize = 1;
        }
        if (newSize < 0.5) {
            newSize = 0.5;
        }
        if (newSize > 2) {
            newSize = 2;
        }
        this.createPaddle(newSize);
    }

    createPaddle(length: number) {
        this.length = length;
        
        this.graphics = this.getComponent(cc.Graphics);
        const g = this.graphics;
        g.clear();

        g.fillColor = new cc.Color(255, 0, 0);
        g.lineWidth = 1;

        let collider = this.getComponent(cc.PhysicsPolygonCollider);
        if (!collider) {
            collider = this.addComponent(cc.PhysicsPolygonCollider);
        }

        collider.points = [];
        collider.restitution = 1;
        collider.friction = 1;
        collider.density = 0.0005 / length;
        this.getComponent(cc.RigidBody).angularDamping = 16 / length;

        g.moveTo(this.radius * Math.cos(0), this.radius * Math.sin(0));
        
        for (let t = 0; t <= length + 0.001; t += 0.1) {
            let r = this.radius;
            if (t < length / 3) {
                r -= this.height - this.height * 3 * (t / length);
            }
            if (t > length * 2 / 3) {
                r -= this.height - this.height * 3 * (1 - t / length);
            }
            const x = r * Math.cos(t);
            const y = r * Math.sin(t);
            g.lineTo(x, y);
            collider.points.push(cc.v2(x, y));
        }
        collider.points.push(cc.v2(this.radius * Math.cos(length + (Math.asin(this.height * 1.75 / this.radius))), this.radius * Math.sin(length + (Math.asin(this.height * 1.75 / this.radius)))));

        for (let t = length; t >= -0.001; t -= 0.1) {
            const x = (this.radius + this.baseHeight) * Math.cos(t);
            const y = (this.radius + this.baseHeight) * Math.sin(t);
            g.lineTo(x, y);
            collider.points.push(cc.v2(x, y));
        }
        collider.points.push(cc.v2(this.radius * Math.cos(-Math.asin(this.height * 1.75 / this.radius)), this.radius * Math.sin(-Math.asin(this.height * 1.75 / this.radius))));

        let r = this.radius + this.height * 0.75;
        g.circle(r * Math.cos(0), r * Math.sin(0), this.height * 1.75);
        g.circle(r * Math.cos(length), r * Math.sin(length), this.height * 1.75);

        g.fill();
        collider.apply();

        // Add more colors
        const fills: { endStop: number, height: number, color: cc.Color}[] = [];
        for (let t = 0; t < 5; t++) {
            fills.push({ endStop: t / 20, height: this.baseHeight - t * 2, color: new cc.Color(255 / ((t + 1) / 10 + 1), 25, 25) });
        }
        fills.forEach(f => {
            g.fillColor = f.color;
            let r = this.radius + this.baseHeight - f.height;
            g.moveTo(r * Math.cos(f.endStop), r * Math.sin(f.endStop));
            for (let t = f.endStop; t < this.length - f.endStop + 0.001; t += 0.1) {
                let r = this.radius + this.baseHeight - f.height;
                g.lineTo(r * Math.cos(t), r * Math.sin(t));
            }
            for (let t = this.length - f.endStop; t > f.endStop - 0.001; t -= 0.1) {
                let r = this.radius + this.baseHeight;
                g.lineTo(r * Math.cos(t), r * Math.sin(t));
            }
            r = this.radius + this.baseHeight - f.height / 2;
            g.circle(r * Math.cos(f.endStop), r * Math.sin(f.endStop), f.height / 2);
            g.circle(r * Math.cos(length - f.endStop), r * Math.sin(length - f.endStop), f.height / 2);

            g.fill();
        });
    }
}
