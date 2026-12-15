import { type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Cross2Icon,
  HamburgerMenuIcon,
  HomeIcon,
  PersonIcon,
  ReaderIcon,
  SewingPinIcon,
} from "@radix-ui/react-icons";
import { type EditorialAuthState } from "../lib/supabase";
import { type WebsiteScreen, type WebsiteRoute, type Navigate, RouteLink } from "./navigation";
import { CopyLink } from "./CopyLink";

export function SiteHeader({
  active,
  auth,
  menuOpen,
  onMenuChange,
  onNavigate,
  onSignIn,
  onSignOut,
}: {
  active: WebsiteScreen;
  auth: EditorialAuthState;
  menuOpen: boolean;
  onMenuChange: (open: boolean) => void;
  onNavigate: (route: WebsiteRoute) => void;
  onSignIn: () => void;
  onSignOut: () => void;
}) {
  const navigation = [
    { id: "home" as const, label: "Discover", route: { screen: "home" } as WebsiteRoute },
    { id: "stories" as const, label: "Stories", route: { screen: "stories" } as WebsiteRoute },
    { id: "journey" as const, label: "Journeys", route: { screen: "journey" } as WebsiteRoute },
    ...(auth.status === "authorized" ? [{ id: "studio" as const, label: "Studio", route: { screen: "studio" } as WebsiteRoute }] : []),
  ];
  const signedIn = auth.status === "authorized" || auth.status === "unauthorized";
  const checkingAccess = auth.status === "loading";
  const authLabel = checkingAccess ? "Checking access…" : signedIn ? "Sign out" : "Sign in";
  const handleAuthAction = signedIn ? onSignOut : onSignIn;

  return (
    <header className="web-header">
      <div className="web-container web-header-inner">
        <RouteLink className="web-brand" to={{ screen: "home" }} navigate={onNavigate}>
          <Sunrise /><span>OUR HONEST DAYS</span>
        </RouteLink>
        <nav className="web-nav" aria-label="Primary navigation">
          {navigation.map((item) => {
            const current = active === item.id || (active === "story" && item.id === "stories");
            return <RouteLink key={item.id} className={current ? "active" : undefined} aria-current={current ? "page" : undefined} to={item.route} navigate={onNavigate}>{item.label}</RouteLink>;
          })}
        </nav>
        <div className="web-header-actions">
          {signedIn || active === "studio" ? <button className="web-sign-in" disabled={checkingAccess} onClick={handleAuthAction}><PersonIcon /> {authLabel}</button> :
            <RouteLink className="web-sign-in" to={{ screen: "about" }} navigate={onNavigate}>About us</RouteLink>}
          <button
            className="web-menu-button"
            aria-controls="web-mobile-menu"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            onClick={() => onMenuChange(!menuOpen)}
          >
            {menuOpen ? <Cross2Icon /> : <HamburgerMenuIcon />}
          </button>
        </div>
      </div>
      <nav id="web-mobile-menu" className="web-mobile-menu" data-open={menuOpen ? "true" : "false"} aria-label="Mobile navigation">
        {navigation.map((item) => (
          <RouteLink key={item.id} to={item.route} navigate={onNavigate}>{item.label}</RouteLink>
        ))}
        <RouteLink to={{ screen: "about" }} navigate={onNavigate}>About us</RouteLink>
        {signedIn && <button onClick={handleAuthAction}>{authLabel}</button>}
      </nav>
    </header>
  );
}

export function Sunrise() {
  return <svg className="sunrise" width="36" height="28" viewBox="0 0 42 32" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M2 25h38M8 30h26" /><path d="M10 24a11 11 0 0 1 22 0" fill="currentColor" />
    <path d="M21 2v6m-10-4 3 6M3 11l5 4M31 4l-3 6m11 1-5 4" />
  </svg>;
}

export function WebsiteDialog({ children, description, onOpenChange, open, title }: { children: ReactNode; description: string; onOpenChange: (open: boolean) => void; open: boolean; title: string }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="web-dialog-overlay" />
        <Dialog.Content className="web-dialog-content">
          <Dialog.Close className="web-dialog-close" aria-label="Close dialog"><Cross2Icon /></Dialog.Close>
          <Dialog.Title className="web-dialog-title">{title}</Dialog.Title>
          <Dialog.Description className="web-dialog-description">{description}</Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function WebsiteTabBar({ active, onNavigate }: { active: WebsiteScreen; onNavigate: (route: WebsiteRoute) => void }) {
  const items = [
    { id: "home" as const, label: "Home", icon: <HomeIcon />, route: { screen: "home" } as WebsiteRoute },
    { id: "stories" as const, label: "Stories", icon: <ReaderIcon />, route: { screen: "stories" } as WebsiteRoute },
    { id: "journey" as const, label: "Journey", icon: <SewingPinIcon />, route: { screen: "journey" } as WebsiteRoute },
    { id: "about" as const, label: "About", icon: <PersonIcon />, route: { screen: "about" } as WebsiteRoute },
  ];
  return <nav className="web-tab-bar" aria-label="Mobile primary navigation">{items.map((item) => {
    const current = item.id === active || (active === "story" && item.id === "stories");
    return <RouteLink className={current ? "active" : undefined} aria-current={current ? "page" : undefined} key={item.id} to={item.route} navigate={onNavigate}>{item.icon}<span>{item.label}</span></RouteLink>;
  })}</nav>;
}

export function SiteFooter({ onNavigate }: { onNavigate: Navigate }) {
  return (
    <footer className="web-footer"><div className="web-container web-footer-grid">
      <div><strong>OUR HONEST DAYS</strong><p>Christian stories for the lives we’re living.</p></div>
      <nav aria-label="Footer navigation">
        <RouteLink navigate={onNavigate} to={{ screen: "stories" }}>Stories</RouteLink>
        <RouteLink navigate={onNavigate} to={{ screen: "journey" }}>Journeys</RouteLink>
        <RouteLink navigate={onNavigate} to={{ screen: "about" }}>About</RouteLink>
        <RouteLink navigate={onNavigate} to={{ screen: "privacy" }}>Privacy &amp; Analytics Policy</RouteLink>
      </nav>
      <div className="web-footer-note"><CopyLink path="/feed.xml" label="Copy RSS link" /></div>
    </div></footer>
  );
}
