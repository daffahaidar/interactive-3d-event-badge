"use client";
import { NeutralToneMapping } from "three";
import { Canvas } from "@react-three/fiber";
import { useGLTF, Environment, Lightformer } from "@react-three/drei";
import { Physics } from "@react-three/rapier";
import Band from "@/components/band";

useGLTF.preload("/assets/3d/card.glb");

if (typeof window !== "undefined") {
  const originalWarn = console.warn;
  console.warn = (...args: any[]) => {
    const msg = args[0];
    if (typeof msg === "string") {
      if (
        msg.includes("THREE.Clock") ||
        msg.includes("deprecated parameters") ||
        msg.includes("THREE.WebGLProgram")
      ) {
        return;
      }
    }
    originalWarn(...args);
  };
}

export default function Register() {
  return (
    <div className="relative h-screen w-full bg-white">
      <div className="flex h-screen w-full ">
        <Canvas
          camera={{ position: [0, 0, 13], fov: 25 }}
          // keeps texture colors true; the default ACES washed out the card photo
          gl={{ toneMapping: NeutralToneMapping }}
          // touch-action: none, or mobile browsers take a finger drag as a scroll/pull-to-refresh
          // and cancel the pointer, so the card can't be dragged by touch
          style={{ backgroundColor: "transparent", touchAction: "none" }}
        >
          <ambientLight intensity={Math.PI} />
          <Physics
            debug={false}
            interpolate
            gravity={[0, -40, 0]}
            timeStep={1 / 60}
          >
            <Band
              name="Daffa Haidar N. Z."
              role="Senior Software Engineer"
              title="Software Engineer"
              backText="Core Team"
              photo="/assets/images/daffa.png"
              logo="/assets/images/company-logo.png"
              cardBackground="/assets/images/card-texture.avif"
              lanyardFabric="/assets/images/lanyard-texture.jpg"
            />
          </Physics>
          <Environment blur={0.75}>
            <Lightformer
              intensity={2}
              color="white"
              position={[0, -1, 5]}
              rotation={[0, 0, Math.PI / 3]}
              scale={[100, 0.1, 1]}
            />
            <Lightformer
              intensity={3}
              color="white"
              position={[-1, -1, 1]}
              rotation={[0, 0, Math.PI / 3]}
              scale={[100, 0.1, 1]}
            />
            <Lightformer
              intensity={3}
              color="white"
              position={[1, 1, 1]}
              rotation={[0, 0, Math.PI / 3]}
              scale={[100, 0.1, 1]}
            />
            <Lightformer
              intensity={10}
              color="white"
              position={[-10, 0, 14]}
              rotation={[0, Math.PI / 2, Math.PI / 3]}
              scale={[100, 10, 1]}
            />
          </Environment>
        </Canvas>
      </div>
    </div>
  );
}
