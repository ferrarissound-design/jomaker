import { makeMovingPlatform } from './moving-platform-polish.js';

const addFaceBand = (view, group, color, y = .2, h = .08, z = .42) => {
  const band = view.box(.72, h, .035, color);
  band.position.set(-.06, y, z);
  group.add(band);
  return band;
};

const addTopCap = (view, group, color, y = .47, w = .91, d = .82) => {
  const cap = view.box(w, .10, d, color);
  cap.position.y = y;
  group.add(cap);
  return cap;
};

const makeAdventureBlock = (view, base, top, accent) => {
  const T = view.THREE;
  const group = new T.Group();
  const body = view.box(.94, .94, .76, base);
  body.position.y = -.01;
  group.add(body);
  addTopCap(view, group, top);
  addFaceBand(view, group, accent, .18, .07, .395);
  const lower = view.box(.48, .055, .03, accent);
  lower.position.set(.13, -.23, .395);
  group.add(lower);
  return group;
};

const makeCrackedBlock = view => {
  const group = makeAdventureBlock(view, '#d59661', '#f0bd79', '#b76d4c');
  const crack = (x, y, angle, h) => {
    const slash = view.box(.055, h, .035, '#754738');
    slash.position.set(x, y, .425);
    slash.rotation.z = angle;
    group.add(slash);
  };
  crack(-.13, .10, .72, .38);
  crack(.05, -.08, -.62, .33);
  crack(.20, .15, .88, .25);
  return group;
};

const makeAnimeCrate = view => {
  const T = view.THREE;
  const group = new T.Group();
  const body = view.box(.82, .82, .72, '#b77b53');
  group.add(body);
  const top = view.box(.76, .09, .76, '#dda06a');
  top.position.y = .37;
  group.add(top);
  const slashA = view.box(.065, .68, .035, '#6e4938');
  slashA.position.z = .38;
  slashA.rotation.z = .76;
  const slashB = slashA.clone();
  slashB.rotation.z = -.76;
  group.add(slashA, slashB);
  return group;
};

const makePressurePlate = view => {
  const T = view.THREE;
  const group = new T.Group();
  const base = view.box(.88, .11, .68, '#587d87');
  base.position.y = -.39;
  group.add(base);
  const button = view.box(.72, .09, .61, '#a8d9df');
  button.position.y = -.31;
  group.add(button);
  group.userData.button = button;
  return group;
};

const makeCartoonCannon = (view, props) => {
  const T = view.THREE;
  const group = new T.Group();
  const body = view.sphere(.58, .52, .55, '#596a72');
  body.position.y = -.10;
  group.add(body);
  const cheek = view.sphere(.36, .30, .58, '#82929a');
  cheek.position.set(-.04, .02, .02);
  group.add(cheek);
  const barrel = view.cylinder(.20, .64, '#35464d', 12);
  barrel.rotation.z = Math.PI / 2;
  barrel.position.set(.30, .08, 0);
  group.add(barrel);
  const rim = view.torus(.205, .045, '#a7b4b9');
  rim.rotation.y = Math.PI / 2;
  rim.position.set(.61, .08, 0);
  group.add(rim);
  const foot = view.box(.62, .12, .61, '#8e9da2');
  foot.position.y = -.43;
  group.add(foot);
  if (props?.direction === 'left') group.rotation.y = Math.PI;
  return group;
};

const makeAnimeSpring = view => {
  const T = view.THREE;
  const group = new T.Group();
  const base = view.box(.82, .17, .66, '#dc704c');
  base.position.y = -.36;
  group.add(base);
  const baseGlow = view.box(.66, .055, .69, '#ffb06b');
  baseGlow.position.y = -.26;
  group.add(baseGlow);
  const top = view.box(.72, .12, .64, '#ffd46f');
  top.position.y = .14;
  group.add(top);
  const shine = view.box(.48, .035, .67, '#fff1b0');
  shine.position.y = .215;
  group.add(shine);
  const coilGeometry = view.geometry('anime-stage-spring', () => {
    const points = [];
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const angle = t * Math.PI * 6;
      points.push(new T.Vector3(Math.cos(angle) * .19, -.23 + t * .34, Math.sin(angle) * .12));
    }
    return new T.TubeGeometry(new T.CatmullRomCurve3(points), 48, .035, 6, false);
  });
  group.add(view.mesh(coilGeometry, view.material('#65506b')));
  return group;
};

const makeAnimeDoor = (view, enemy = false) => {
  const T = view.THREE;
  const group = new T.Group();
  const bodyColor = enemy ? '#725f91' : '#906750';
  const trimColor = enemy ? '#493c61' : '#644638';
  const body = view.box(.68, .90, .46, bodyColor);
  body.position.y = -.04;
  group.add(body);
  const crown = view.sphere(.68, .34, .46, bodyColor);
  crown.position.y = .38;
  group.add(crown);
  const inset = view.box(.47, .63, .035, trimColor);
  inset.position.set(0, -.07, .25);
  group.add(inset);
  const insetGlow = view.box(.34, .08, .04, enemy ? '#a994c7' : '#c99b78');
  insetGlow.position.set(0, .18, .275);
  group.add(insetGlow);
  if (enemy) {
    const gem = view.sphere(.12, .12, .055, '#e5c75e');
    gem.position.set(0, -.08, .29);
    group.add(gem);
  } else {
    const knob = view.sphere(.065, .065, .05, '#f2d9a6');
    knob.position.set(.18, -.08, .29);
    group.add(knob);
  }
  return group;
};

const makeAnimeSwitch = (view, timed = false) => {
  const T = view.THREE;
  const group = new T.Group();
  const base = view.box(.82, .22, .68, timed ? '#c58a50' : '#d86e5b');
  base.position.y = -.31;
  group.add(base);
  const lip = view.box(.68, .06, .70, timed ? '#f1c176' : '#f6a17f');
  lip.position.y = -.18;
  group.add(lip);
  const button = view.sphere(.34, .22, .34, timed ? '#ffe79a' : '#fff4d8');
  button.position.y = -.06;
  group.add(button);
  if (timed) {
    const ring = view.torus(.20, .035, '#7d5a39');
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, .22, .08);
    group.add(ring);
  }
  group.userData.button = button;
  return group;
};

export function makeStagePart(view, type, props) {
  if (type === 'switchBlock') return makeAdventureBlock(view, '#d86f69', '#ffaaa3', '#934c51');
  if (type === 'pressureBlock') return makeAdventureBlock(view, '#65a9b9', '#a8e3e8', '#477783');
  if (type === 'timerBlock') return makeAdventureBlock(view, '#c68b55', '#f5c985', '#8c5c3e');
  if (type === 'breakable') return makeCrackedBlock(view);
  if (type === 'movingPlatform') return makeMovingPlatform(view, props);
  if (type === 'crate') return makeAnimeCrate(view);
  if (type === 'plate') return makePressurePlate(view);
  if (type === 'cannon') return makeCartoonCannon(view, props);
  if (type === 'spring') return makeAnimeSpring(view);
  if (type === 'door') return makeAnimeDoor(view, false);
  if (type === 'enemyDoor') return makeAnimeDoor(view, true);
  if (type === 'switch') return makeAnimeSwitch(view, false);
  if (type === 'timerSwitch') return makeAnimeSwitch(view, true);
  return null;
}
