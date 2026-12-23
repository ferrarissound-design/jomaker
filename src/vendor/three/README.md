[Three.js 0.180.0](https://www.npmjs.com/package/three/v/0.180.0) (MIT)

Unmodified ES modules from the npm release. Both files are needed for local
2.5D rendering. To reproduce this directory from the project root, run

```sh
npm pack three@0.180.0
tar -xzf three-0.180.0.tgz -C src/vendor/three --strip-components=2 package/build/three.module.min.js package/build/three.core.min.js
tar -xzf three-0.180.0.tgz -C src/vendor/three --strip-components=1 package/LICENSE
rm three-0.180.0.tgz
```
