import { MobileRuntime } from "./mobile";
import OurHonestDaysApp from "./app/OurHonestDaysApp";

export default function DevicePreviewApp() {
  return (
    <MobileRuntime>
      <OurHonestDaysApp mode="device" />
    </MobileRuntime>
  );
}
