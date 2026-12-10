'use strict';

// The shaft follows +Y from the lower hand to the blade; the socket sets the roll.
async function loadGardenSpade() {
    const { scene } = await new THREE.GLTFLoader().loadAsync('models/garden-spade.glb');
    return scene;
}

const placeGardenSpade = (() => {
    const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
    const basis = new THREE.Matrix4();
    return (spade, joints) => {
        joints.rodgripr.getWorldPosition(spade.position);
        joints.rodguider.getWorldPosition(y).sub(spade.position).normalize();
        joints.toolright.getWorldPosition(x).sub(spade.position);
        x.addScaledVector(y,-x.dot(y)).normalize();
        z.crossVectors(x,y);
        spade.quaternion.setFromRotationMatrix(basis.makeBasis(x,y,z));
    };
})();
