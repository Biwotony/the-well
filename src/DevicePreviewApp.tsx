import { MobileRuntime } from "./mobile";
import Prototype from "./Prototype";

export default function DevicePreviewApp() {
  return (
    <MobileRuntime>
      <Prototype mode="device" />
    </MobileRuntime>
  );
}
