"use strict";

(() => {
  const BASE_WIDTH = 960;
  const BASE_HEIGHT = 600;
  const PLAYABLE_BOUNDS = { left: 66, right: 894, top: 66, bottom: 534 };
  const PLAYER_RADIUS = 12;
  const PLAYER_SPEED = 205;
  const FLOOR_TILE_COLLAPSE_SECONDS = 2;
  // A configuration is exact: its listed poles are ON and every other pole is OFF.
  const FIELD_CONFIGURATIONS = {
    SOLAR: {
      id: "SOLAR",
      color: "#ffd166",
      activePoleIds: ["ember-west", "violet-east"],
      description: "Ember / West and Violet / East ON; Gold / East and Jade / West OFF."
    },
    LUNAR: {
      id: "LUNAR",
      color: "#8bd5e2",
      activePoleIds: ["gold-east", "jade-west"],
      description: "Gold / East and Jade / West ON; Ember / West and Violet / East OFF."
    }
  };
  // Advance only when the exact expected configuration is reached, in this order.
  const REQUIRED_FIELD_SEQUENCE = ["SOLAR", "LUNAR", "SOLAR", "LUNAR"];
  const LEVEL_ONE_TUBE_POINTS = [
    [126, 300], [245, 300], [245, 252], [325, 252],
    [325, 390], [380, 390], [380, 300], [450, 300],
    [480, 268], [520, 268], [520, 300], [600, 300],
    [635, 250], [635, 300], [842, 300]
  ];
  const LEVEL_TWO_TUBE_POINTS = [
    [126, 300], [220, 300], [220, 220], [280, 220],
    [280, 310], [330, 310], [330, 210], [370, 210],
    [370, 280], [450, 280], [480, 245], [510, 245],
    [510, 290], [585, 290], [585, 345], [620, 345],
    [620, 270], [680, 270], [680, 330], [745, 330],
    [745, 260], [800, 260], [800, 300], [842, 300]
  ];
  const LEVELS = {
    1: {
      title: "The First Resonance",
      caption: "Level 1 · The First Resonance",
      accent: "#d98a50",
      subtitle: "A quiet introduction to the four forces.",
      objective: "Alternate SOLAR → LUNAR → SOLAR → LUNAR, then keep SOLAR active to focus the ion into the target.",
      instructions: "Click a pole or switch below, or press 1–4 then Space. Exact patterns matter: SOLAR uses Ember and Violet; LUNAR uses Gold and Jade. No wind or unstable-floor hazards are active.",
      simplifiedCourt: true,
      desertWind: false,
      unstableFloor: false
    },
    2: {
      title: "The Sunken Spire",
      caption: "Level 2 · The Sunken Spire",
      accent: "#6d9e91",
      subtitle: "A shifting chamber beneath the old city.",
      objective: "Alternate SOLAR → LUNAR → SOLAR → LUNAR, steer the ion through the advanced tube, and avoid the unstable floor.",
      instructions: "Watch the live wind direction. Unstable tiles collapse two seconds after you enter them; move clear before they give way.",
      simplifiedCourt: false,
      desertWind: true,
      unstableFloor: true
    }
  };

  const menuScreen = document.querySelector("#menu-screen");
  const gameScreen = document.querySelector("#game-screen");
  const canvas = document.querySelector("#game-canvas");
  const context = canvas.getContext("2d");
  const gameHeading = document.querySelector("#game-heading");
  const gameCaption = document.querySelector("#game-caption");
  const gameStatus = document.querySelector("#game-status");
  const fieldProgress = document.querySelector("#field-progress");
  const windPanel = document.querySelector("#wind-panel");
  const windDirection = document.querySelector("#wind-direction");
  const windFeedback = document.querySelector("#wind-feedback");
  const levelObjective = document.querySelector("#level-objective");
  const levelInstructions = document.querySelector("#level-instructions");
  const victoryScreen = document.querySelector("#victory-screen");
  const victoryTitle = document.querySelector("#victory-title");
  const victoryMessage = document.querySelector("#victory-message");
  const victoryScore = document.querySelector("#victory-score");
  const victoryPuzzleStatus = document.querySelector("#victory-puzzle-status");
  const victoryRestartButton = document.querySelector("#victory-restart-button");
  const nextLevelButton = document.querySelector("#next-level-button");
  const victoryMenuButton = document.querySelector("#victory-menu-button");
  const failureScreen = document.querySelector("#failure-screen");
  const failureTitle = document.querySelector("#failure-title");
  const failureMessage = document.querySelector("#failure-message");
  const failureScore = document.querySelector("#failure-score");
  const failurePuzzleStatus = document.querySelector("#failure-puzzle-status");
  const retryLevelButton = document.querySelector("#retry-level-button");
  const failureMenuButton = document.querySelector("#failure-menu-button");
  const restartLevelButton = document.querySelector("#restart-level-button");
  const hudCurrentLevel = document.querySelector("#hud-current-level");
  const hudIonStatus = document.querySelector("#hud-ion-status");
  const hudIonProgress = document.querySelector("#hud-ion-progress");
  const hudPuzzleProgress = document.querySelector("#hud-puzzle-progress");
  const hudFieldConfig = document.querySelector("#hud-field-config");
  const hudNodeStatus = document.querySelector("#hud-node-status");
  const hudScore = document.querySelector("#hud-score");
  const hudPuzzleFeedback = document.querySelector("#hud-puzzle-feedback");
  const hudFloorStatus = document.querySelector("#hud-floor-status");
  const hudPoleStates = new Map([
    ["ember-west", document.querySelector("#hud-pole-ember")],
    ["gold-east", document.querySelector("#hud-pole-gold")],
    ["jade-west", document.querySelector("#hud-pole-jade")],
    ["violet-east", document.querySelector("#hud-pole-violet")]
  ]);
  const levelButtons = Array.from(document.querySelectorAll(".level-card"));
  const poleButtons = Array.from(document.querySelectorAll(".pole-toggle"));
  const startButton = document.querySelector("#start-button");
  const menuButton = document.querySelector("#menu-button");

  class MapObject {
    constructor({
      x,
      y,
      id = "",
      label,
      color,
      shape,
      interactionRadius = 0,
      collisionRadius = 0
    }) {
      this.x = x;
      this.y = y;
      this.id = id;
      this.label = label;
      this.color = color;
      this.shape = shape;
      this.interactionRadius = interactionRadius;
      this.collisionRadius = collisionRadius;
      this.active = false;
    }

    draw() {
      if (this.interactionRadius) drawInteractionZone(this);

      context.save();
      context.translate(this.x, this.y);
      if (this.shape === "obelisk") drawObelisk(this);
      if (this.shape === "node-hex") drawHexNode(this);
      if (this.shape === "node-ring") drawRingNode(this);
      if (this.shape === "ion") drawIonStart(this);
      if (this.shape === "target") drawTarget(this);
      context.restore();

      drawObjectLabel(this);
    }
  }

  class UnstableFloorTile {
    constructor({ x, y, width, height, label }) {
      this.x = x;
      this.y = y;
      this.width = width;
      this.height = height;
      this.label = label;
      this.reset();
    }

    reset() {
      this.state = "stable";
      this.elapsed = 0;
    }

    containsPlayer(player) {
      return circleIntersectsRect(player.x, player.y, player.radius, this);
    }

    update(deltaSeconds, player) {
      if (this.state === "stable" && this.containsPlayer(player)) {
        this.state = "warning";
        this.elapsed = 0;
        return false;
      }

      if (this.state !== "warning") return false;

      this.elapsed = Math.min(
        FLOOR_TILE_COLLAPSE_SECONDS,
        this.elapsed + deltaSeconds
      );
      if (this.elapsed < FLOOR_TILE_COLLAPSE_SECONDS) return false;

      this.state = "collapsed";
      return true;
    }

    draw() {
      context.save();
      if (this.state === "collapsed") {
        roundedRectPath(this.x, this.y, this.width, this.height, 5);
        context.fillStyle = "#49372b";
        context.fill();
        roundedRectPath(this.x + 5, this.y + 5, this.width - 10, this.height - 10, 4);
        context.fillStyle = "#211f1c";
        context.fill();
        context.strokeStyle = "#c17d50";
        context.lineWidth = 2;
        context.beginPath();
        context.moveTo(this.x + 10, this.y + 9);
        context.lineTo(this.x + this.width - 13, this.y + this.height - 9);
        context.moveTo(this.x + this.width - 9, this.y + 12);
        context.lineTo(this.x + 13, this.y + this.height - 12);
        context.stroke();
        context.fillStyle = "#d9a57a";
        context.font = "700 8px sans-serif";
        context.textAlign = "center";
        context.fillText("OPEN SHAFT", this.x + this.width / 2, this.y + this.height / 2 + 3);
        context.restore();
        return;
      }

      roundedRectPath(this.x, this.y, this.width, this.height, 5);
      context.fillStyle = this.state === "warning"
        ? "rgba(178, 91, 48, 0.72)"
        : "rgba(132, 91, 54, 0.76)";
      context.fill();
      context.strokeStyle = this.state === "warning"
        ? `rgba(255, 218, 125, ${0.62 + Math.sin(game.elapsed * 12) * 0.3})`
        : "rgba(255, 226, 172, 0.72)";
      context.lineWidth = this.state === "warning" ? 3 : 1.5;
      context.stroke();

      context.strokeStyle = "rgba(72, 49, 34, 0.55)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(this.x + 9, this.y + 10);
      context.lineTo(this.x + this.width - 10, this.y + this.height - 11);
      context.moveTo(this.x + this.width - 13, this.y + 9);
      context.lineTo(this.x + 11, this.y + this.height - 10);
      context.stroke();

      context.fillStyle = "#fff0d4";
      context.font = "700 9px sans-serif";
      context.textAlign = "center";
      const tileText = this.state === "warning"
        ? `${this.label} · ${Math.max(0.1, FLOOR_TILE_COLLAPSE_SECONDS - this.elapsed).toFixed(1)}s`
        : `${this.label} · UNSTABLE`;
      context.fillText(tileText, this.x + this.width / 2, this.y + this.height / 2 + 3);
      context.restore();
    }
  }

  class WindingTube {
    constructor(points, color, channelRadius = 13) {
      this.color = color;
      this.label = "WINDING TUBE";
      this.channelRadius = channelRadius;
      this.setPoints(points);
    }

    setPoints(points) {
      this.points = points;
      this.segmentLengths = [];
      this.totalLength = 0;
      for (let index = 0; index < points.length - 1; index += 1) {
        const [x1, y1] = points[index];
        const [x2, y2] = points[index + 1];
        const length = Math.hypot(x2 - x1, y2 - y1);
        this.segmentLengths.push(length);
        this.totalLength += length;
      }
    }

    positionAtDistance(distance) {
      let remaining = Math.max(0, Math.min(distance, this.totalLength));
      for (let index = 0; index < this.segmentLengths.length; index += 1) {
        const length = this.segmentLengths[index];
        if (remaining <= length || index === this.segmentLengths.length - 1) {
          const start = this.points[index];
          const end = this.points[index + 1];
          const progress = length ? remaining / length : 0;
          const dx = end[0] - start[0];
          const dy = end[1] - start[1];
          return {
            x: start[0] + dx * progress,
            y: start[1] + dy * progress,
            directionX: length ? dx / length : 1,
            directionY: length ? dy / length : 0
          };
        }
        remaining -= length;
      }
      const last = this.points[this.points.length - 1];
      return { x: last[0], y: last[1], directionX: 1, directionY: 0 };
    }

    closestPoint(x, y) {
      let best = { x: this.points[0][0], y: this.points[0][1], distance: Infinity };
      let distanceBeforeSegment = 0;

      this.segmentLengths.forEach((length, index) => {
        const start = this.points[index];
        const end = this.points[index + 1];
        const dx = end[0] - start[0];
        const dy = end[1] - start[1];
        const progress = length
          ? Math.max(0, Math.min(1, ((x - start[0]) * dx + (y - start[1]) * dy) / (length * length)))
          : 0;
        const closestX = start[0] + dx * progress;
        const closestY = start[1] + dy * progress;
        const separation = Math.hypot(x - closestX, y - closestY);
        if (separation < best.distance) {
          best = {
            x: closestX,
            y: closestY,
            distance: separation,
            distanceAlongPath: distanceBeforeSegment + length * progress
          };
        }
        distanceBeforeSegment += length;
      });

      return best;
    }

    containsCircle(x, y, radius) {
      const availableRadius = this.channelRadius - radius;
      return availableRadius >= 0 && this.closestPoint(x, y).distance <= availableRadius;
    }

    draw() {
      context.save();
      context.lineCap = "round";
      context.lineJoin = "round";
      tracePoints(this.points);
      context.strokeStyle = "rgba(91, 54, 35, 0.62)";
      context.lineWidth = 38;
      context.stroke();
      tracePoints(this.points);
      context.strokeStyle = this.color;
      context.lineWidth = 27;
      context.stroke();
      tracePoints(this.points);
      context.setLineDash([3, 10]);
      context.strokeStyle = "rgba(255, 231, 184, 0.68)";
      context.lineWidth = 2;
      context.stroke();
      context.setLineDash([]);
      context.restore();

      context.save();
      context.fillStyle = "#603d2c";
      context.font = "700 10px sans-serif";
      context.textAlign = "center";
      context.fillText(this.label, 480, 226);
      context.restore();
    }
  }

  class DesertWind {
    constructor() {
      this.patterns = [
        { name: "EAST GUST", directionX: 1, directionY: 0, strength: 70, duration: 5 },
        { name: "SOUTHWEST CROSSWIND", directionX: -0.8, directionY: 0.6, strength: 86, duration: 4 },
        { name: "NORTHWEST CROSSWIND", directionX: -0.8, directionY: -0.6, strength: 78, duration: 5 }
      ];
      this.particles = Array.from({ length: 44 }, (_, index) => ({
        x: (index * 239) % BASE_WIDTH,
        y: (index * 137) % BASE_HEIGHT,
        length: 5 + (index % 4) * 2
      }));
      this.reset();
    }

    reset() {
      this.elapsed = 0;
      this.enabled = false;
      this.directionX = 0;
      this.directionY = 0;
      this.strength = 0;
      this.name = "CALM";
      this.currentPattern = null;
      this.particles.forEach((particle, index) => {
        particle.x = (index * 239) % BASE_WIDTH;
        particle.y = (index * 137) % BASE_HEIGHT;
      });
    }

    update(deltaSeconds, enabled) {
      this.enabled = enabled;
      if (!enabled) {
        this.directionX = 0;
        this.directionY = 0;
        this.strength = 0;
        this.name = "CALM";
        this.currentPattern = null;
        return;
      }

      this.elapsed += deltaSeconds;
      const cycleLength = this.patterns.reduce((sum, pattern) => sum + pattern.duration, 0);
      let phaseTime = this.elapsed % cycleLength;
      let patternIndex = 0;
      while (phaseTime >= this.patterns[patternIndex].duration) {
        phaseTime -= this.patterns[patternIndex].duration;
        patternIndex = (patternIndex + 1) % this.patterns.length;
      }

      const current = this.patterns[patternIndex];
      const next = this.patterns[(patternIndex + 1) % this.patterns.length];
      const transitionDuration = 1.2;
      const transition = Math.max(
        0,
        Math.min(1, (phaseTime - (current.duration - transitionDuration)) / transitionDuration)
      );
      const blend = transition * transition * (3 - 2 * transition);
      const blendedX = current.directionX + (next.directionX - current.directionX) * blend;
      const blendedY = current.directionY + (next.directionY - current.directionY) * blend;
      const magnitude = Math.hypot(blendedX, blendedY) || 1;
      this.directionX = blendedX / magnitude;
      this.directionY = blendedY / magnitude;
      this.strength = current.strength + (next.strength - current.strength) * blend;
      this.name = blend > 0.12 ? `${current.name} SHIFTING` : current.name;
      this.currentPattern = current.name;

      this.particles.forEach((particle) => {
        const drift = this.strength * 0.72 * deltaSeconds;
        particle.x = (particle.x + this.directionX * drift + BASE_WIDTH) % BASE_WIDTH;
        particle.y = (particle.y + this.directionY * drift + BASE_HEIGHT) % BASE_HEIGHT;
      });
    }

    getState() {
      return {
        enabled: this.enabled,
        directionX: this.directionX,
        directionY: this.directionY,
        strength: this.strength
      };
    }

    getDirectionLabel() {
      if (Math.abs(this.directionY) < 0.35) return this.directionX >= 0 ? "EAST" : "WEST";
      if (Math.abs(this.directionX) < 0.35) return this.directionY >= 0 ? "SOUTH" : "NORTH";
      return `${this.directionY < 0 ? "NORTH" : "SOUTH"}${this.directionX < 0 ? "WEST" : "EAST"}`;
    }

    draw() {
      if (!this.enabled) return;
      context.save();
      context.lineCap = "round";
      context.strokeStyle = "rgba(255, 237, 199, 0.34)";
      context.lineWidth = 1.4;
      this.particles.forEach((particle) => {
        context.beginPath();
        context.moveTo(particle.x, particle.y);
        context.lineTo(
          particle.x - this.directionX * particle.length,
          particle.y - this.directionY * particle.length
        );
        context.stroke();
      });
      context.restore();
    }
  }

  class DriftingIon {
    constructor(startX, startY) {
      this.radius = 6;
      this.startX = startX;
      this.startY = startY;
      this.trail = [];
      this.particles = [];
      this.reset();
    }

    reset() {
      this.x = this.startX;
      this.y = this.startY;
      this.pathDistance = 0;
      this.speed = 0;
      this.lateralOffset = 0;
      this.lateralVelocity = 0;
      this.windAlongSpeed = 0;
      this.windCrossSpeed = 0;
      this.windBoundaryPressure = false;
      this.directionX = 1;
      this.directionY = 0;
      this.elapsed = 0;
      this.trailTimer = 0;
      this.particleTimer = 0;
      this.particleCount = 0;
      this.targetReached = false;
      this.lastCollision = null;
      this.trail.length = 0;
      this.particles.length = 0;
    }

    update(deltaSeconds, configuration, powered, windState) {
      const delta = Math.min(deltaSeconds, 0.05);
      this.elapsed += delta;
      if (this.targetReached) return;

      if (powered) {
        // Signed speed follows the tube centerline: SOLAR advances, LUNAR reverses.
        const center = windingTube.positionAtDistance(this.pathDistance);
        const windScale = windState.enabled ? 0.88 : 0;
        this.windAlongSpeed =
          (windState.directionX * center.directionX + windState.directionY * center.directionY)
          * windState.strength * windScale;
        this.windCrossSpeed =
          (-windState.directionX * center.directionY + windState.directionY * center.directionX)
          * windState.strength * windScale;
        const fieldSpeed = configuration
          ? configuration.id === "SOLAR" ? 108 : -76
          : 0;
        const desiredSpeed = fieldSpeed + this.windAlongSpeed;
        const response = 1 - Math.exp(-4.5 * delta);
        this.speed += (desiredSpeed - this.speed) * response;
        const nextDistance = Math.max(
          0,
          Math.min(windingTube.totalLength, this.pathDistance + this.speed * delta)
        );
        const nextPosition = windingTube.positionAtDistance(nextDistance);
        const lateralAcceleration =
          this.windCrossSpeed * 0.22 - this.lateralOffset * 1.6 - this.lateralVelocity * 3.1;
        this.lateralVelocity += lateralAcceleration * delta;
        const maximumOffset = windingTube.channelRadius - this.radius - 1.5;
        const proposedOffset = this.lateralOffset + this.lateralVelocity * delta;
        const nextOffset = Math.max(-maximumOffset, Math.min(maximumOffset, proposedOffset));
        this.windBoundaryPressure = nextOffset !== proposedOffset;
        if (this.windBoundaryPressure) this.lateralVelocity *= 0.2;
        const candidateX = nextPosition.x - nextPosition.directionY * nextOffset;
        const candidateY = nextPosition.y + nextPosition.directionX * nextOffset;
        const collision = getIonCollision(candidateX, candidateY, this.radius);

        if (collision) {
          this.lastCollision = collision;
          this.speed *= -0.2;
          this.lateralVelocity *= -0.25;
        } else {
          this.lastCollision = null;
          this.pathDistance = nextDistance;
          this.lateralOffset = nextOffset;
          this.x = candidateX;
          this.y = candidateY;
          this.directionX = nextPosition.directionX * (this.speed < 0 ? -1 : 1);
          this.directionY = nextPosition.directionY * (this.speed < 0 ? -1 : 1);

          if (Math.hypot(this.x - targetZone.x, this.y - targetZone.y) <= 25 - this.radius) {
            this.targetReached = true;
            this.speed = 0;
          }
        }
      } else {
        this.speed = 0;
        this.lateralOffset = 0;
        this.lateralVelocity = 0;
        this.windAlongSpeed = 0;
        this.windCrossSpeed = 0;
        this.windBoundaryPressure = false;
        const hoverDistance = Math.max(0, Math.sin(this.elapsed * 2.7) * 1.4);
        const hoverPosition = windingTube.positionAtDistance(hoverDistance);
        this.x = hoverPosition.x;
        this.y = hoverPosition.y;
      }

      this.updateEffects(delta);
    }

    updateEffects(delta) {
      this.trailTimer += delta;
      if (this.trailTimer >= 0.035 && Math.abs(this.speed) > 4) {
        this.trailTimer = 0;
        this.trail.push({ x: this.x, y: this.y, life: 0.4, maxLife: 0.4 });
        if (this.trail.length > 18) this.trail.shift();
      }

      this.particleTimer += delta;
      if (this.particleTimer >= 0.09) {
        this.particleTimer = 0;
        const angle = this.particleCount * 2.399963;
        const velocity = 8 + (this.particleCount % 3) * 3;
        this.particles.push({
          x: this.x,
          y: this.y,
          velocityX: Math.cos(angle) * velocity,
          velocityY: Math.sin(angle) * velocity,
          life: 0.38,
          maxLife: 0.38,
          size: 1.5 + (this.particleCount % 2)
        });
        this.particleCount += 1;
      }

      this.trail.forEach((point) => {
        point.life -= delta;
      });
      this.trail = this.trail.filter((point) => point.life > 0);

      this.particles.forEach((particle) => {
        particle.x += particle.velocityX * delta;
        particle.y += particle.velocityY * delta;
        particle.velocityX *= 0.97;
        particle.velocityY *= 0.97;
        particle.life -= delta;
      });
      this.particles = this.particles.filter((particle) => particle.life > 0);
    }

    draw(color) {
      this.trail.forEach((point) => {
        context.save();
        context.globalAlpha = point.life / point.maxLife * 0.42;
        context.fillStyle = color;
        context.beginPath();
        context.arc(point.x, point.y, 3.5, 0, Math.PI * 2);
        context.fill();
        context.restore();
      });

      this.particles.forEach((particle) => {
        context.save();
        context.globalAlpha = particle.life / particle.maxLife;
        context.fillStyle = color;
        context.beginPath();
        context.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
        context.fill();
        context.restore();
      });

      context.save();
      context.shadowColor = color;
      context.shadowBlur = 18;
      context.beginPath();
      context.arc(this.x, this.y, this.radius + 2, 0, Math.PI * 2);
      context.fillStyle = "rgba(255, 246, 214, 0.96)";
      context.fill();
      context.shadowBlur = 0;
      context.strokeStyle = color;
      context.lineWidth = 3;
      context.stroke();
      context.beginPath();
      context.arc(this.x, this.y, 2.5, 0, Math.PI * 2);
      context.fillStyle = "#fff";
      context.fill();
      context.restore();
    }
  }

  const obelisks = [
    new MapObject({
      id: "ember-west", x: 190, y: 166, label: "EMBER / WEST", color: "#d66f3f",
      shape: "obelisk", interactionRadius: 59, collisionRadius: 22
    }),
    new MapObject({
      id: "gold-east", x: 770, y: 166, label: "GOLD / EAST", color: "#d2a13e",
      shape: "obelisk", interactionRadius: 59, collisionRadius: 22
    }),
    new MapObject({
      id: "jade-west", x: 190, y: 434, label: "JADE / WEST", color: "#398b78",
      shape: "obelisk", interactionRadius: 59, collisionRadius: 22
    }),
    new MapObject({
      id: "violet-east", x: 770, y: 434, label: "VIOLET / EAST", color: "#8965a8",
      shape: "obelisk", interactionRadius: 59, collisionRadius: 22
    })
  ];

  const quadrupoleNodes = [
    new MapObject({
      x: 410, y: 350, label: "NODE A", color: "#4279b2", shape: "node-hex",
      collisionRadius: 18
    }),
    new MapObject({
      x: 550, y: 330, label: "NODE B", color: "#b35d8b", shape: "node-ring",
      collisionRadius: 18
    })
  ];

  const ionStart = new MapObject({
    x: 126, y: 300, label: "ION START", color: "#347f9b", shape: "ion"
  });

  const windingTube = new WindingTube(LEVEL_ONE_TUBE_POINTS, "#d18b53");

  const targetZone = new MapObject({
    x: 842, y: 300, label: "TARGET", color: "#538e62", shape: "target"
  });
  const ion = new DriftingIon(ionStart.x, ionStart.y);
  const wind = new DesertWind();

  const obstacles = [
    { x: 326, y: 112, width: 122, height: 48, label: "RUIN 01" },
    { x: 512, y: 112, width: 122, height: 48, label: "RUIN 02" },
    { x: 326, y: 440, width: 122, height: 48, label: "RUIN 03" },
    { x: 512, y: 440, width: 122, height: 48, label: "RUIN 04" }
  ];

  const unstableFloorTiles = [
    new UnstableFloorTile({ x: 448, y: 164, width: 78, height: 56, label: "TILE 1" }),
    new UnstableFloorTile({ x: 655, y: 168, width: 78, height: 60, label: "TILE 2" }),
    new UnstableFloorTile({ x: 238, y: 354, width: 78, height: 64, label: "TILE 3" }),
    new UnstableFloorTile({ x: 650, y: 386, width: 78, height: 64, label: "TILE 4" })
  ];

  function activeObstacles() {
    return LEVELS[game.selectedLevel].simplifiedCourt ? [] : obstacles;
  }

  function activeFloorTiles() {
    return LEVELS[game.selectedLevel].unstableFloor ? unstableFloorTiles : [];
  }

  const game = {
    screen: "menu",
    selectedLevel: 1,
    elapsed: 0,
    lastFrame: 0,
    player: { x: 94, y: 360, radius: PLAYER_RADIUS, directionX: 1, directionY: 0 },
    failed: false,
    blocked: false,
    blockedByCollapsedFloor: false,
    score: 0,
    completionAwarded: false,
    nearbyObelisk: null,
    selectedPoleIndex: 0,
    sequenceStep: 0,
    sequenceComplete: false,
    currentConfiguration: null,
    statusOverride: null
  };

  const movementKeys = {
    w: "up",
    arrowup: "up",
    s: "down",
    arrowdown: "down",
    a: "left",
    arrowleft: "left",
    d: "right",
    arrowright: "right"
  };

  function chooseLevel(level) {
    game.selectedLevel = level;

    levelButtons.forEach((button) => {
      const selected = Number(button.dataset.level) === level;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
      button.querySelector(".level-state").textContent = selected ? "Selected" : "Select level";
    });
  }

  function startGame() {
    const level = LEVELS[game.selectedLevel];
    game.screen = "game";
    game.elapsed = 0;
    game.player.x = 94;
    game.player.y = 360;
    game.player.fallen = false;
    game.failed = false;
    game.blocked = false;
    game.blockedByCollapsedFloor = false;
    game.score = 0;
    game.completionAwarded = false;
    game.nearbyObelisk = null;
    game.selectedPoleIndex = 0;
    game.sequenceStep = 0;
    game.sequenceComplete = false;
    game.currentConfiguration = null;
    game.statusOverride = null;
    obelisks.forEach((obelisk) => {
      obelisk.active = false;
    });
    unstableFloorTiles.forEach((tile) => tile.reset());
    windingTube.setPoints(level.simplifiedCourt ? LEVEL_ONE_TUBE_POINTS : LEVEL_TWO_TUBE_POINTS);
    ion.reset();
    wind.reset();
    wind.update(0, level.desertWind);
    gameHeading.textContent = level.title;
    gameCaption.textContent = level.caption;
    levelObjective.textContent = level.objective;
    levelInstructions.textContent = level.instructions;
    victoryScreen.hidden = true;
    failureScreen.hidden = true;
    nextLevelButton.hidden = true;
    gameStatus.textContent = "Complete the field sequence to awaken the ion.";
    windPanel.hidden = !level.desertWind;
    updatePoleControls();
    showExpectedConfiguration();
    updateWindPanel();
    updateHud();
    menuScreen.hidden = true;
    gameScreen.hidden = false;
    resizeCanvas();
    startButton.blur();
    gameHeading.focus();
  }

  function showLevelVictory() {
    const levelOneComplete = game.selectedLevel === 1;
    game.screen = "victory";
    victoryTitle.textContent = levelOneComplete ? "Level 1 complete!" : "Level 2 complete!";
    victoryMessage.textContent = levelOneComplete
      ? "You alternated the fields and focused the ion through the winding tube."
      : "The ion has reached the target in the Sunken Spire.";
    victoryScore.textContent = String(game.score);
    victoryPuzzleStatus.textContent =
      `${REQUIRED_FIELD_SEQUENCE.length} / ${REQUIRED_FIELD_SEQUENCE.length} patterns · Ion focused`;
    nextLevelButton.hidden = !levelOneComplete;
    gameScreen.hidden = true;
    failureScreen.hidden = true;
    victoryScreen.hidden = false;
    if (levelOneComplete) nextLevelButton.focus();
    else victoryRestartButton.focus();
  }

  function proceedToLevelTwo() {
    chooseLevel(2);
    startGame();
    nextLevelButton.blur();
  }

  function showMenu() {
    game.screen = "menu";
    gameScreen.hidden = true;
    victoryScreen.hidden = true;
    failureScreen.hidden = true;
    menuScreen.hidden = false;
    document.querySelector(".level-card.is-selected").focus();
  }

  function resizeCanvas() {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;

    const pixelRatio = window.devicePixelRatio || 1;
    canvas.width = Math.round(bounds.width * pixelRatio);
    canvas.height = Math.round(bounds.height * pixelRatio);
    context.setTransform(
      canvas.width / BASE_WIDTH,
      0,
      0,
      canvas.height / BASE_HEIGHT,
      0,
      0
    );
    render();
  }

  function update(deltaSeconds) {
    if (game.screen !== "game" || game.failed) return;
    game.elapsed += deltaSeconds;
    const level = LEVELS[game.selectedLevel];
    wind.update(deltaSeconds, level.desertWind);
    ion.update(deltaSeconds, game.currentConfiguration, game.sequenceComplete, wind.getState());
    if (ion.targetReached && !game.completionAwarded) {
      game.score += 500;
      game.completionAwarded = true;
    }
    if (!ion.targetReached && updateUnstableFloor(deltaSeconds)) return;
    updateNearbyObelisk();
    updateWindPanel();
    refreshGameStatus();
  }

  function updateUnstableFloor(deltaSeconds) {
    for (const tile of activeFloorTiles()) {
      const collapsed = tile.update(deltaSeconds, game.player);
      if (collapsed && tile.containsPlayer(game.player)) {
        game.failed = true;
        game.screen = "failure";
        game.player.fallen = true;
        failureTitle.textContent = "The floor gave way";
        failureMessage.textContent = `${tile.label} collapsed beneath you. Restart Level 2 to try again.`;
        failureScore.textContent = String(game.score);
        failurePuzzleStatus.textContent =
          `${game.sequenceStep} / ${REQUIRED_FIELD_SEQUENCE.length} patterns complete · ${tile.label} collapsed`;
        gameScreen.hidden = true;
        victoryScreen.hidden = true;
        failureScreen.hidden = false;
        gameStatus.textContent = `You fell through ${tile.label.toLowerCase()}. Restart Level 2 to continue.`;
        fieldProgress.textContent = `FAILED: ${tile.label} collapsed beneath you.`;
        updateHud();
        retryLevelButton.focus();
        return true;
      }
    }

    return false;
  }

  function updateHud() {
    const level = LEVELS[game.selectedLevel];
    const routeProgress = Math.round(
      Math.max(0, Math.min(1, ion.pathDistance / windingTube.totalLength)) * 100
    );
    hudCurrentLevel.textContent = level.caption;
    hudIonProgress.textContent = `Tube route: ${routeProgress}%`;
    hudScore.textContent = String(game.score);
    hudPuzzleFeedback.textContent = fieldProgress.textContent;

    if (game.failed) {
      hudIonStatus.textContent = "Fallen";
      hudPuzzleProgress.textContent = "Failed";
    } else if (ion.targetReached) {
      hudIonStatus.textContent = "Focused";
      hudPuzzleProgress.textContent = "4 / 4 · Complete";
    } else if (!game.sequenceComplete) {
      hudIonStatus.textContent = "Dormant";
      hudPuzzleProgress.textContent =
        `${game.sequenceStep} / ${REQUIRED_FIELD_SEQUENCE.length} aligned · Next ${REQUIRED_FIELD_SEQUENCE[game.sequenceStep]}`;
    } else if (ion.lastCollision) {
      hudIonStatus.textContent = "Redirecting";
      hudPuzzleProgress.textContent = "Sequence complete · Steering";
    } else if (!game.currentConfiguration && Math.abs(ion.speed) > 4) {
      hudIonStatus.textContent = "Wind-driven drift";
      hudPuzzleProgress.textContent = "Sequence complete · Restore a field";
    } else if (!game.currentConfiguration) {
      hudIonStatus.textContent = "Awaiting field";
      hudPuzzleProgress.textContent = "Sequence complete · Restore a field";
    } else {
      hudIonStatus.textContent = ion.speed < -4
        ? "Moving toward start"
        : ion.speed > 4
          ? "Moving toward target"
          : "Holding position";
      hudPuzzleProgress.textContent = "4 / 4 · Sequence complete";
    }

    hudFieldConfig.textContent = game.currentConfiguration
      ? game.currentConfiguration.id
      : "Unbalanced";
    hudNodeStatus.textContent = game.failed
      ? `${quadrupoleNodes.length} / ${quadrupoleNodes.length} linked · Paused`
      : ion.targetReached
        ? `${quadrupoleNodes.length} / ${quadrupoleNodes.length} linked · Focused`
        : game.currentConfiguration
          ? `${quadrupoleNodes.length} / ${quadrupoleNodes.length} linked · ${game.currentConfiguration.id}`
          : `${quadrupoleNodes.length} / ${quadrupoleNodes.length} · Standby`;

    obelisks.forEach((pole) => {
      const element = hudPoleStates.get(pole.id);
      if (!element) return;
      const state = pole.active ? "ON" : "OFF";
      element.classList.toggle("is-on", pole.active);
      element.querySelector("strong").textContent = state;
      element.setAttribute("aria-label", `${pole.label}: ${state}`);
    });

    const floorTiles = activeFloorTiles();
    const warningTiles = floorTiles.filter((tile) => tile.state === "warning");
    const collapsedCount = floorTiles.filter((tile) => tile.state === "collapsed").length;
    if (game.failed) {
      hudFloorStatus.textContent = "Failure · floor collapsed";
    } else if (warningTiles.length) {
      const tile = warningTiles[0];
      const remaining = Math.max(0.1, FLOOR_TILE_COLLAPSE_SECONDS - tile.elapsed);
      hudFloorStatus.textContent =
        `${tile.label} · ${remaining.toFixed(1)}s · ${warningTiles.length} warning`;
    } else {
      const stableCount = floorTiles.length - collapsedCount;
      hudFloorStatus.textContent = `${stableCount} stable · ${collapsedCount} collapsed`;
    }
  }

  function updateWindPanel() {
    const enabled = LEVELS[game.selectedLevel].desertWind;
    windPanel.hidden = !enabled;
    if (!enabled) {
      windDirection.textContent = "CALM · 0 strength";
      windFeedback.textContent = "Wind is disabled for this level.";
      return;
    }

    const directionText = `${wind.getDirectionLabel()} · ${Math.round(wind.strength)} strength`;
    if (windDirection.textContent !== directionText) windDirection.textContent = directionText;

    let feedback = "Gusts shift continuously. Complete the pole sequence to release the ion.";
    if (ion.targetReached) {
      feedback = "The ion is focused in the target; wind no longer affects it.";
    } else if (ion.windBoundaryPressure) {
      feedback = "Crosswind is pressing the ion toward the tube wall. Change the field to counter it.";
    } else if (game.sequenceComplete && game.currentConfiguration) {
      const direction = ion.windAlongSpeed > 8
        ? "toward the target"
        : ion.windAlongSpeed < -8
          ? "toward the start"
          : "sideways";
      const fieldDirection = game.currentConfiguration.id === "SOLAR" ? 1 : -1;
      const resistsField = Math.abs(ion.windAlongSpeed) > 8
        && Math.sign(ion.windAlongSpeed) !== fieldDirection;
      feedback = `${wind.name} pushes ${direction} and ${resistsField ? "opposes" : "reinforces"} the ${game.currentConfiguration.id} field.`;
    } else if (game.sequenceComplete && Math.abs(ion.windAlongSpeed) > 8) {
      feedback = `${wind.name} is pushing the ion ${ion.windAlongSpeed > 0 ? "toward the target" : "toward the start"}; restore an exact pole pattern to steer it.`;
    }

    if (windFeedback.textContent !== feedback) windFeedback.textContent = feedback;
  }

  function refreshGameStatus() {
    let message = "Use WASD or the arrow keys to explore the court.";
    const warningTile = activeFloorTiles().find((tile) => tile.state === "warning");
    if (ion.targetReached) {
      const levelOneComplete = game.selectedLevel === 1;
      message = levelOneComplete
        ? "Level 1 complete! The ion has been focused into the target zone."
        : "Level 2 complete! The ion has been focused into the target zone.";
      fieldProgress.textContent = levelOneComplete
        ? "SUCCESS: LEVEL 1 ION FOCUSED IN THE TARGET ZONE."
        : "SUCCESS: LEVEL 2 ION FOCUSED IN THE TARGET ZONE.";
      showLevelVictory();
    } else if (ion.lastCollision) {
      message = `The ion struck ${ion.lastCollision}; the tube field is redirecting it.`;
    } else if (warningTile) {
      message = `${warningTile.label} is unstable. Move clear before it collapses.`;
    } else if (game.statusOverride) {
      message = game.statusOverride;
    } else if (game.blockedByCollapsedFloor) {
      message = "A collapsed floor tile blocks this path. Find another route.";
    } else if (game.blocked) {
      message = "Stone walls and sandstone ruins block this path.";
    } else if (game.nearbyObelisk) {
      message = `Within reach of ${game.nearbyObelisk.label}. Press E or click the pole to toggle it.`;
    } else if (game.selectedLevel === 2 && game.sequenceComplete && ion.windBoundaryPressure) {
      message = "A crosswind is pushing the ion toward the tube wall. Adjust the poles to stabilize its path.";
    } else if (game.selectedLevel === 2 && game.sequenceComplete && Math.abs(ion.windAlongSpeed) > 12) {
      message = `Wind is pushing the ion ${ion.windAlongSpeed > 0 ? "toward the target" : "toward the start"}; adjust the field to counter it.`;
    } else if (!game.sequenceComplete) {
      message = "Complete the SOLAR / LUNAR sequence to awaken the ion.";
    } else if (!game.currentConfiguration) {
      message = "The field is unbalanced; restore an exact SOLAR or LUNAR pattern.";
    } else if (game.currentConfiguration.id === "SOLAR") {
      message = "SOLAR drives the ion forward through the tube toward the target.";
    } else {
      message = "LUNAR reverses the ion along the tube toward its starting point.";
    }

    if (gameStatus.textContent !== message) gameStatus.textContent = message;
    updateHud();
  }

  function updateNearbyObelisk() {
    game.nearbyObelisk = obelisks.find((obelisk) => {
      return Math.hypot(game.player.x - obelisk.x, game.player.y - obelisk.y)
        <= obelisk.interactionRadius;
    }) || null;
  }

  function updatePoleControls() {
    poleButtons.forEach((button) => {
      const index = obelisks.findIndex((obelisk) => obelisk.id === button.dataset.poleId);
      const pole = obelisks[index];
      if (!pole) return;

      button.textContent = `${index + 1}. ${pole.label} — ${pole.active ? "ON" : "OFF"}`;
      button.setAttribute("aria-label", `Toggle ${pole.label}; currently ${pole.active ? "active" : "inactive"}`);
      button.setAttribute("aria-pressed", String(pole.active));
      button.classList.toggle("is-on", pole.active);
      button.classList.toggle("is-selected", index === game.selectedPoleIndex);
    });
  }

  function detectFieldConfiguration() {
    return Object.values(FIELD_CONFIGURATIONS).find((configuration) => {
      return obelisks.every((obelisk) => {
        return obelisk.active === configuration.activePoleIds.includes(obelisk.id);
      });
    }) || null;
  }

  function showExpectedConfiguration() {
    if (game.sequenceComplete) {
      const activeName = game.currentConfiguration ? game.currentConfiguration.id : "TRANSITIONING";
      fieldProgress.textContent = `Sequence complete! Free controls: ${activeName} field.`;
      return;
    }

    const expectedId = REQUIRED_FIELD_SEQUENCE[game.sequenceStep];
    const expected = FIELD_CONFIGURATIONS[expectedId];
    fieldProgress.textContent =
      `Step ${game.sequenceStep + 1}/${REQUIRED_FIELD_SEQUENCE.length} — Set ${expected.id}: ${expected.description}`;
  }

  function updateFieldPuzzle() {
    game.currentConfiguration = detectFieldConfiguration();

    if (game.sequenceComplete) {
      showExpectedConfiguration();
      return;
    }

    const expectedId = REQUIRED_FIELD_SEQUENCE[game.sequenceStep];
    const expected = FIELD_CONFIGURATIONS[expectedId];
    if (game.currentConfiguration && game.currentConfiguration.id === expectedId) {
      game.score += 100;
      game.sequenceStep += 1;
      if (game.sequenceStep === REQUIRED_FIELD_SEQUENCE.length) {
        game.sequenceComplete = true;
        fieldProgress.textContent = "Sequence complete! The quadrupole field is stable. Free controls are enabled.";
        return;
      }

      const next = FIELD_CONFIGURATIONS[REQUIRED_FIELD_SEQUENCE[game.sequenceStep]];
      fieldProgress.textContent =
        `Correct: ${expectedId} field aligned. Next, alternate to ${next.id}: ${next.description}`;
      return;
    }

    if (game.currentConfiguration) {
      fieldProgress.textContent =
        `Incorrect order: ${game.currentConfiguration.id} is active; step ${game.sequenceStep + 1} requires ${expectedId}.`;
      return;
    }

    showExpectedConfiguration();
  }

  function selectPole(index) {
    if (index < 0 || index >= obelisks.length) return;
    game.selectedPoleIndex = index;
    game.statusOverride =
      `Selected ${obelisks[index].label} (${obelisks[index].active ? "ON" : "OFF"}). Press Space to switch it.`;
    updatePoleControls();
    refreshGameStatus();
    render();
  }

  function togglePole(index) {
    if (game.failed) return;
    const pole = obelisks[index];
    if (!pole) return;

    game.selectedPoleIndex = index;
    pole.active = !pole.active;
    game.statusOverride = null;
    updateNearbyObelisk();
    updatePoleControls();
    updateFieldPuzzle();
    refreshGameStatus();
    render();
  }

  function toggleNearbyPole() {
    if (!game.nearbyObelisk) {
      game.statusOverride = "Move within a colored obelisk ring before pressing E.";
      refreshGameStatus();
      return;
    }
    togglePole(obelisks.indexOf(game.nearbyObelisk));
  }

  function handleCanvasClick(event) {
    const bounds = canvas.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / bounds.width) * BASE_WIDTH;
    const y = ((event.clientY - bounds.top) / bounds.height) * BASE_HEIGHT;
    const index = obelisks.findIndex((obelisk) => Math.hypot(x - obelisk.x, y - obelisk.y) <= 43);
    if (index !== -1) togglePole(index);
  }

  function movePlayer(deltaX, deltaY) {
    if (game.failed) return;
    game.blocked = false;
    game.blockedByCollapsedFloor = false;
    const player = game.player;
    const nextX = player.x + deltaX;
    const nextY = player.y + deltaY;

    if (collidesAt(nextX, player.y)) {
      game.blocked = true;
    } else {
      player.x = nextX;
    }
    if (collidesAt(player.x, nextY)) {
      game.blocked = true;
    } else {
      player.y = nextY;
    }
  }

  function collidesAt(x, y, radius = game.player.radius) {
    if (
      x - radius < PLAYABLE_BOUNDS.left ||
      x + radius > PLAYABLE_BOUNDS.right ||
      y - radius < PLAYABLE_BOUNDS.top ||
      y + radius > PLAYABLE_BOUNDS.bottom
    ) {
      return true;
    }

    if (activeObstacles().some((obstacle) => circleIntersectsRect(x, y, radius, obstacle))) {
      return true;
    }

    const collapsedTile = activeFloorTiles().find((tile) => {
      return tile.state === "collapsed" && circleIntersectsRect(x, y, radius, tile);
    });
    if (collapsedTile) {
      game.blockedByCollapsedFloor = true;
      return true;
    }

    return obelisks.some((obelisk) => {
      return Math.hypot(x - obelisk.x, y - obelisk.y)
        < radius + obelisk.collisionRadius;
    });
  }

  function getIonCollision(x, y, radius) {
    if (
      x - radius < PLAYABLE_BOUNDS.left ||
      x + radius > PLAYABLE_BOUNDS.right ||
      y - radius < PLAYABLE_BOUNDS.top ||
      y + radius > PLAYABLE_BOUNDS.bottom
    ) {
      return "the outer court wall";
    }

    const obstacle = activeObstacles().find((item) => circleIntersectsRect(x, y, radius, item));
    if (obstacle) return obstacle.label;

    const obelisk = obelisks.find((item) => {
      return Math.hypot(x - item.x, y - item.y) < radius + item.collisionRadius;
    });
    if (obelisk) return obelisk.label;

    const node = quadrupoleNodes.find((item) => {
      return Math.hypot(x - item.x, y - item.y) < radius + item.collisionRadius;
    });
    if (node) return node.label;
    if (!windingTube.containsCircle(x, y, radius)) return "the winding-tube boundary";
    return null;
  }

  function circleIntersectsRect(x, y, radius, rectangle) {
    const closestX = Math.max(rectangle.x, Math.min(x, rectangle.x + rectangle.width));
    const closestY = Math.max(rectangle.y, Math.min(y, rectangle.y + rectangle.height));
    const deltaX = x - closestX;
    const deltaY = y - closestY;
    return deltaX * deltaX + deltaY * deltaY < radius * radius;
  }

  function roundedRectPath(x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.lineTo(x + width - r, y);
    context.quadraticCurveTo(x + width, y, x + width, y + r);
    context.lineTo(x + width, y + height - r);
    context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    context.lineTo(x + r, y + height);
    context.quadraticCurveTo(x, y + height, x, y + height - r);
    context.lineTo(x, y + r);
    context.quadraticCurveTo(x, y, x + r, y);
    context.closePath();
  }

  function polygonPath(points) {
    context.beginPath();
    context.moveTo(points[0][0], points[0][1]);
    points.slice(1).forEach(([x, y]) => context.lineTo(x, y));
    context.closePath();
  }

  function tracePoints(points) {
    context.beginPath();
    context.moveTo(points[0][0], points[0][1]);
    points.slice(1).forEach(([x, y]) => context.lineTo(x, y));
  }

  function drawCourt(level) {
    const ground = context.createLinearGradient(0, 0, BASE_WIDTH, BASE_HEIGHT);
    ground.addColorStop(0, "#98633f");
    ground.addColorStop(0.5, "#bb8854");
    ground.addColorStop(1, "#8a5738");
    context.fillStyle = ground;
    context.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);

    roundedRectPath(20, 20, 920, 560, 24);
    context.fillStyle = "#70482f";
    context.fill();
    context.strokeStyle = "#d4a36a";
    context.lineWidth = 3;
    context.stroke();

    const floor = context.createLinearGradient(0, 44, 0, 556);
    floor.addColorStop(0, "#dfbd83");
    floor.addColorStop(0.55, "#d3ad73");
    floor.addColorStop(1, "#c89962");
    roundedRectPath(42, 42, 876, 516, 19);
    context.fillStyle = floor;
    context.fill();
    context.strokeStyle = "rgba(255, 229, 178, 0.68)";
    context.lineWidth = 2;
    context.stroke();

    context.save();
    roundedRectPath(56, 56, 848, 488, 14);
    context.clip();
    if (!level.simplifiedCourt) {
      context.strokeStyle = "rgba(111, 73, 47, 0.12)";
      context.lineWidth = 1;
      for (let x = 86; x < 900; x += 68) {
        context.beginPath();
        context.moveTo(x, 58);
        context.lineTo(x, 542);
        context.stroke();
      }
      for (let y = 90; y < 550; y += 62) {
        context.beginPath();
        context.moveTo(58, y);
        context.lineTo(902, y);
        context.stroke();
      }

      for (let index = 0; index < 68; index += 1) {
        const x = 76 + ((index * 137) % 810);
        const y = 72 + ((index * 83) % 450);
        context.fillStyle = index % 2 ? "rgba(255, 236, 191, 0.16)" : "rgba(104, 68, 43, 0.09)";
        context.beginPath();
        context.arc(x, y, index % 3 === 0 ? 2 : 1, 0, Math.PI * 2);
        context.fill();
      }
    } else {
      context.strokeStyle = "rgba(255, 232, 183, 0.12)";
      context.lineWidth = 1;
      context.beginPath();
      context.ellipse(480, 300, 204, 124, 0, 0, Math.PI * 2);
      context.stroke();
    }
    context.restore();

    context.strokeStyle = "rgba(112, 74, 47, 0.32)";
    context.lineWidth = 2;
    context.beginPath();
    context.ellipse(480, 300, 228, 146, 0, 0, Math.PI * 2);
    context.stroke();
    context.strokeStyle = "rgba(255, 232, 183, 0.42)";
    context.lineWidth = 1;
    context.beginPath();
    context.ellipse(480, 300, 217, 137, 0, 0, Math.PI * 2);
    context.stroke();

    drawCornerInlays();
  }

  function drawCornerInlays() {
    const corners = [[75, 75], [885, 75], [75, 525], [885, 525]];
    corners.forEach(([x, y]) => {
      context.save();
      context.translate(x, y);
      context.rotate(Math.PI / 4);
      context.fillStyle = "rgba(119, 73, 43, 0.22)";
      context.fillRect(-7, -7, 14, 14);
      context.strokeStyle = "rgba(255, 232, 183, 0.55)";
      context.lineWidth = 1;
      context.strokeRect(-4, -4, 8, 8);
      context.restore();
    });
  }

  function drawObstacle(obstacle) {
    const { x, y, width, height, label } = obstacle;
    context.save();
    context.fillStyle = "rgba(73, 48, 34, 0.27)";
    roundedRectPath(x + 5, y + 8, width, height, 7);
    context.fill();

    const stone = context.createLinearGradient(x, y, x, y + height);
    stone.addColorStop(0, "#a66f44");
    stone.addColorStop(0.22, "#bf8853");
    stone.addColorStop(1, "#93603e");
    roundedRectPath(x, y, width, height, 6);
    context.fillStyle = stone;
    context.fill();
    context.strokeStyle = "#744b33";
    context.lineWidth = 2;
    context.stroke();

    context.strokeStyle = "rgba(255, 222, 164, 0.54)";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(x + 8, y + 7);
    context.lineTo(x + width - 8, y + 7);
    context.stroke();
    context.strokeStyle = "rgba(88, 55, 37, 0.42)";
    context.beginPath();
    context.moveTo(x + width / 2, y + 13);
    context.lineTo(x + width / 2, y + height - 8);
    context.stroke();

    context.fillStyle = "rgba(75, 49, 35, 0.64)";
    context.font = "700 9px sans-serif";
    context.textAlign = "center";
    context.fillText(label, x + width / 2, y + height - 9);
    context.restore();
  }

  function drawInteractionZone(obelisk) {
    const nearby = game.nearbyObelisk === obelisk;
    const selected = obelisks[game.selectedPoleIndex] === obelisk;
    context.save();
    context.beginPath();
    context.arc(obelisk.x, obelisk.y, obelisk.interactionRadius, 0, Math.PI * 2);
    context.fillStyle = nearby || selected ? `${obelisk.color}25` : `${obelisk.color}13`;
    context.fill();
    context.setLineDash(selected ? [] : [5, 6]);
    context.strokeStyle = selected ? "#fff0c8" : nearby ? obelisk.color : `${obelisk.color}99`;
    context.lineWidth = selected || nearby ? 2 : 1;
    context.stroke();
    context.setLineDash([]);
    context.restore();
  }

  function drawQuadrupoleField() {
    obelisks.forEach((pole) => {
      quadrupoleNodes.forEach((node, nodeIndex) => {
        const dx = node.x - pole.x;
        const dy = node.y - pole.y;
        const bend = (pole.y < 300 ? 1 : -1) * (nodeIndex === 0 ? 34 : -34);
        const control1 = [pole.x + dx * 0.32, pole.y + dy * 0.22 + bend];
        const control2 = [node.x - dx * 0.28, node.y - dy * 0.22 + bend];

        context.save();
        context.beginPath();
        context.moveTo(pole.x, pole.y);
        context.bezierCurveTo(
          control1[0], control1[1],
          control2[0], control2[1],
          node.x, node.y
        );
        if (pole.active) {
          const color = game.currentConfiguration
            ? FIELD_CONFIGURATIONS[game.currentConfiguration.id].color
            : pole.color;
          context.strokeStyle = color;
          context.shadowColor = color;
          context.shadowBlur = 12;
          context.globalAlpha = 0.5;
          context.lineWidth = 8;
          context.stroke();
          context.shadowBlur = 0;
          context.globalAlpha = 0.95;
          context.setLineDash([7, 9]);
          context.lineDashOffset = -game.elapsed * 16;
          context.lineWidth = 2.5;
          context.stroke();
        } else {
          context.strokeStyle = "rgba(91, 72, 52, 0.14)";
          context.setLineDash([3, 10]);
          context.lineWidth = 1;
          context.stroke();
        }
        context.restore();
      });
    });

    if (obelisks.some((pole) => pole.active)) {
      const color = game.currentConfiguration
        ? FIELD_CONFIGURATIONS[game.currentConfiguration.id].color
        : obelisks.find((pole) => pole.active).color;
      context.save();
      context.beginPath();
      context.moveTo(quadrupoleNodes[0].x, quadrupoleNodes[0].y);
      context.bezierCurveTo(455, 315, 500, 365, quadrupoleNodes[1].x, quadrupoleNodes[1].y);
      context.strokeStyle = color;
      context.shadowColor = color;
      context.shadowBlur = 10;
      context.lineWidth = 4;
      context.globalAlpha = 0.78;
      context.stroke();
      context.restore();
    }
  }

  function drawObelisk(obelisk) {
    context.save();
    context.shadowColor = obelisk.active ? obelisk.color : "rgba(70, 42, 28, 0.3)";
    context.shadowBlur = obelisk.active ? 22 : 10;
    context.shadowOffsetY = 5;
    polygonPath([[-24, 21], [-17, 12], [17, 12], [24, 21], [0, 29]]);
    context.fillStyle = "#704831";
    context.fill();
    context.shadowBlur = 0;
    context.shadowOffsetY = 0;

    polygonPath([[-17, 13], [-13, -17], [0, -34], [13, -17], [17, 13], [0, 20]]);
    context.fillStyle = obelisk.color;
    context.fill();
    context.strokeStyle = "rgba(255, 235, 190, 0.8)";
    context.lineWidth = 1.5;
    context.stroke();
    polygonPath([[0, -34], [13, -17], [17, 13], [0, 20]]);
    context.fillStyle = "rgba(85, 55, 39, 0.26)";
    context.fill();
    context.beginPath();
    context.moveTo(0, -25);
    context.lineTo(0, 12);
    context.strokeStyle = "rgba(255, 240, 205, 0.72)";
    context.lineWidth = 2;
    context.stroke();

    roundedRectPath(-18, -54, 36, 14, 5);
    context.fillStyle = obelisk.active ? obelisk.color : "rgba(83, 64, 49, 0.88)";
    context.fill();
    context.fillStyle = "#fff2d6";
    context.font = "700 8px sans-serif";
    context.textAlign = "center";
    context.fillText(obelisk.active ? "ON" : "OFF", 0, -44);
    context.restore();
  }

  function drawHexNode(node) {
    context.save();
    context.shadowColor = node.color;
    context.shadowBlur = 14;
    polygonPath([[0, -20], [18, -10], [18, 10], [0, 20], [-18, 10], [-18, -10]]);
    context.fillStyle = "#f4dba9";
    context.fill();
    context.shadowBlur = 0;
    context.strokeStyle = node.color;
    context.lineWidth = 5;
    context.stroke();
    context.beginPath();
    context.arc(0, 0, 5, 0, Math.PI * 2);
    context.fillStyle = node.color;
    context.fill();
    context.restore();
  }

  function drawRingNode(node) {
    context.save();
    context.shadowColor = node.color;
    context.shadowBlur = 13;
    context.beginPath();
    context.arc(0, 0, 19, 0, Math.PI * 2);
    context.fillStyle = "#f1d8a4";
    context.fill();
    context.shadowBlur = 0;
    context.beginPath();
    context.arc(0, 0, 13, 0, Math.PI * 2);
    context.strokeStyle = node.color;
    context.lineWidth = 5;
    context.stroke();
    context.beginPath();
    context.moveTo(-8, 0);
    context.lineTo(8, 0);
    context.moveTo(0, -8);
    context.lineTo(0, 8);
    context.strokeStyle = "#714b34";
    context.lineWidth = 2;
    context.stroke();
    context.restore();
  }

  function drawIonStart(ion) {
    context.save();
    context.beginPath();
    context.arc(0, 0, 17, 0, Math.PI * 2);
    context.fillStyle = "rgba(235, 244, 224, 0.9)";
    context.fill();
    context.strokeStyle = ion.color;
    context.lineWidth = 4;
    context.stroke();
    polygonPath([[0, -9], [8, 0], [0, 9], [-8, 0]]);
    context.fillStyle = ion.color;
    context.fill();
    context.restore();
  }

  function drawTarget(target) {
    context.save();
    context.beginPath();
    context.arc(0, 0, 25, 0, Math.PI * 2);
    context.fillStyle = "rgba(83, 142, 98, 0.12)";
    context.fill();
    context.strokeStyle = target.color;
    context.lineWidth = 3;
    context.stroke();
    context.beginPath();
    context.arc(0, 0, 15, 0, Math.PI * 2);
    context.strokeStyle = "rgba(83, 142, 98, 0.72)";
    context.lineWidth = 2;
    context.stroke();
    context.beginPath();
    context.arc(0, 0, 5, 0, Math.PI * 2);
    context.fillStyle = target.color;
    context.fill();
    context.restore();
  }

  function drawObjectLabel(mapObject) {
    context.save();
    context.font = "700 9px sans-serif";
    context.textAlign = "center";
    const width = Math.max(54, context.measureText(mapObject.label).width + 14);
    const y = mapObject.shape === "obelisk" ? mapObject.y + 35 : mapObject.y + 31;
    roundedRectPath(mapObject.x - width / 2, y, width, 16, 5);
    context.fillStyle = "rgba(77, 52, 37, 0.82)";
    context.fill();
    context.fillStyle = "#f6e5c4";
    context.fillText(mapObject.label, mapObject.x, y + 11);
    context.restore();
  }

  function drawPlayer() {
    const player = game.player;
    if (player.fallen) return;
    context.save();
    context.translate(player.x, player.y);
    context.shadowColor = "rgba(41, 103, 105, 0.7)";
    context.shadowBlur = 13;
    context.beginPath();
    context.arc(0, 0, player.radius + 2, 0, Math.PI * 2);
    context.fillStyle = "#315f5a";
    context.fill();
    context.shadowBlur = 0;
    context.strokeStyle = "#d8f0d7";
    context.lineWidth = 2;
    context.stroke();
    context.beginPath();
    context.arc(0, 0, 4, 0, Math.PI * 2);
    context.fillStyle = "#fff2c9";
    context.fill();
    context.beginPath();
    context.moveTo(player.directionX * 5, player.directionY * 5);
    context.lineTo(player.directionX * 11 - player.directionY * 4, player.directionY * 11 + player.directionX * 4);
    context.lineTo(player.directionX * 11 + player.directionY * 4, player.directionY * 11 - player.directionX * 4);
    context.closePath();
    context.fillStyle = "#d8f0d7";
    context.fill();
    context.restore();

    context.save();
    context.font = "700 9px sans-serif";
    context.textAlign = "center";
    context.fillStyle = "#264b48";
    context.fillText("YOU", player.x, player.y + 27);
    context.restore();
  }

  function render() {
    if (!context || !canvas.width || !canvas.height) return;

    const level = LEVELS[game.selectedLevel];
    drawCourt(level);
    activeFloorTiles().forEach((tile) => tile.draw());
    wind.draw();
    windingTube.draw();
    drawQuadrupoleField();
    activeObstacles().forEach(drawObstacle);
    obelisks.forEach((obelisk) => obelisk.draw());
    quadrupoleNodes.forEach((node) => node.draw());
    ionStart.draw();
    targetZone.draw();
    const ionColor = game.currentConfiguration
      ? FIELD_CONFIGURATIONS[game.currentConfiguration.id].color
      : "#63b9c9";
    ion.draw(ionColor);
    drawPlayer();

    context.save();
    context.textAlign = "left";
    context.fillStyle = "#65432e";
    context.font = "700 12px sans-serif";
    context.fillText(level.title.toUpperCase(), 78, 91);
    context.textAlign = "right";
    context.fillStyle = level.accent;
    context.fillText("SANDSTONE COURT", 882, 91);
    context.restore();
  }

  function frame(timestamp) {
    const deltaSeconds = game.lastFrame
      ? Math.min((timestamp - game.lastFrame) / 1000, 0.05)
      : 0;
    game.lastFrame = timestamp;
    update(deltaSeconds);
    if (game.screen === "game") render();
    window.requestAnimationFrame(frame);
  }

  levelButtons.forEach((button) => {
    button.addEventListener("click", () => chooseLevel(Number(button.dataset.level)));
  });
  poleButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const index = obelisks.findIndex((obelisk) => obelisk.id === button.dataset.poleId);
      togglePole(index);
    });
  });
  startButton.addEventListener("click", startGame);
  nextLevelButton.addEventListener("click", proceedToLevelTwo);
  restartLevelButton.addEventListener("click", startGame);
  victoryRestartButton.addEventListener("click", startGame);
  retryLevelButton.addEventListener("click", startGame);
  victoryMenuButton.addEventListener("click", showMenu);
  failureMenuButton.addEventListener("click", showMenu);
  menuButton.addEventListener("click", showMenu);
  canvas.addEventListener("click", handleCanvasClick);

  document.addEventListener("keydown", (event) => {
    if (game.screen !== "game" || game.failed) return;

    const key = event.key.toLowerCase();
    const direction = movementKeys[key];
    if (direction) {
      const horizontal = direction === "left" ? -1 : direction === "right" ? 1 : 0;
      const vertical = direction === "up" ? -1 : direction === "down" ? 1 : 0;
      const magnitude = Math.hypot(horizontal, vertical);
      game.player.directionX = horizontal / magnitude;
      game.player.directionY = vertical / magnitude;
      const step = PLAYER_SPEED / 30;
      event.preventDefault();
      game.statusOverride = null;
      movePlayer(
        game.player.directionX * step,
        game.player.directionY * step
      );
      updateNearbyObelisk();
      update(0);
      render();
      return;
    }

    if (/^[1-4]$/.test(key)) {
      event.preventDefault();
      selectPole(Number(key) - 1);
      return;
    }

    if (event.code === "Space" || key === "enter") {
      if (event.target instanceof Element && event.target.closest("button")) return;
      event.preventDefault();
      togglePole(game.selectedPoleIndex);
      return;
    }

    if (key === "e") {
      event.preventDefault();
      toggleNearbyPole();
    }
  });

  window.addEventListener("resize", resizeCanvas);

  if ("ResizeObserver" in window) {
    new ResizeObserver(resizeCanvas).observe(canvas);
  }

  chooseLevel(1);
  window.requestAnimationFrame(frame);
})();
