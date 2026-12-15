/* eslint-disable react-hooks/exhaustive-deps */
import React from "react";
import "./crash.scss";
import Unity from "react-unity-webgl";
import propeller from "../../assets/images/propeller.png";
import Context from "../../context";

let currentFlag = 0;

export default function WebGLStarter() {
  const { GameState, currentNum, time, unityState, myUnityContext, setCurrentTarget } = React.useContext(Context);
  const [target, setTarget] = React.useState(1);
  const [waiting, setWaiting] = React.useState(0);
  const [flag, setFlag] = React.useState(1);

  React.useEffect(() => {
    let myInterval: any;
    if (GameState === "PLAYING") {
      setFlag(2);
      const startTime = Date.now() - time;
      const crash = currentNum;
      const getCurrentTime = (e: number) => {
        const elapsedMs = Date.now() - startTime;
        const p = Math.max(0, Math.min(1, elapsedMs / 10000));
        const current = Math.max(1, Math.min(crash, Math.pow(Math.max(1, crash), p)));
        if (current > 2 && e === 2) setFlag(3);
        else if (current > 10 && e === 3) setFlag(4);
        setTarget((prev) => Math.max(prev, current));
        setCurrentTarget(current);
      };
      myInterval = setInterval(() => {
        getCurrentTime(currentFlag);
      }, 50);
    } else if (GameState === "GAMEEND") {
      setFlag(5);
      setCurrentTarget(currentNum);
      setTarget(currentNum);
    } else if (GameState === "BET") {
      setFlag(1);
      const startWaiting = Date.now() - time;
      setTarget(1);
      setCurrentTarget(1);
      myInterval = setInterval(() => {
        setWaiting(Date.now() - startWaiting);
      }, 20);
    }
    return () => clearInterval(myInterval);
  }, [GameState, unityState]);

  React.useEffect(() => {
    myUnityContext?.send("GameManager", "RequestToken", JSON.stringify({
      gameState: flag
    }));
    currentFlag = flag;
  }, [flag, myUnityContext]);

  return (
    <div className="crash-container">
      <div className="canvas">
        <Unity unityContext={myUnityContext} matchWebGLToCanvasSize={true} />
      </div>
      <div className="crash-text-container">
        {GameState === "BET" ? (
          <div className={`crashtext wait font-9`} >
            <div className="rotate">
              <img width={100} height={100} src={propeller} alt="propellar"></img>
            </div>
            <div className="waiting-font">WAITING FOR NEXT ROUND</div>
            <div className="waiting">
              <div style={{ width: `${(5000 - waiting) * 100 / 5000}%` }}></div>
            </div>
          </div>
        ) : (
          <div className={`crashtext ${GameState === "GAMEEND" && "red"}`}>
            {GameState === "GAMEEND" && <div className="flew-away">FLEW AWAY!</div>}
            <div>
              {(GameState === "GAMEEND" ? Number(currentNum) : target).toFixed(2)} <span className="font-[900]">x</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
