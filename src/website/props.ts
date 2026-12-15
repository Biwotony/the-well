import { type FormEvent } from "react";
import { type EditorialAuthState } from "../lib/supabase";
import { type EditorialQueueItem } from "../lib/editorial";

export type ResponsiveWebsiteProps = {
  approvalBusy: boolean;
  approvalOpen: boolean;
  authBusy: boolean;
  editorialAuth: EditorialAuthState;
  editorialQueue: EditorialQueueItem[];
  editorialQueueError: string;
  editorialQueueLoading: boolean;
  authMessage: string;
  authOpen: boolean;
  email: string;
  onApproval: () => void;
  onApprovalOpenChange: (open: boolean) => void;
  onAuthOpenChange: (open: boolean) => void;
  onEmailChange: (email: string) => void;
  onMagicLink: (event: FormEvent) => void;
  onReview: (item: EditorialQueueItem) => void;
  onSignOut: () => void;
};
