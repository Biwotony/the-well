import {createRoot} from "react-dom/client";
import {WebsiteStudio} from "../src/website/Studio";
const noop=()=>{};
createRoot(document.getElementById("root")!).render(<div className="web-app">
  <WebsiteStudio auth={{status:"authorized",role:"admin",userId:"fixture"}} queue={[]} queueError="" queueLoading={false} onReview={noop} onSignIn={noop} onSignOut={noop}/>
</div>);
