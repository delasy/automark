"use client";

import { useSearchParams } from "next/navigation";
import { useAssistant } from "../../hooks/useAssistant";
import { useLandingOrganization } from "../../hooks/useOrganizations";
import { useSession } from "../../hooks/useSession";
import { useSessionUser } from "../../hooks/useSessionUser";
import { readConsentRequest, type ConsentRequest } from "../../lib/oauth-request";
import { OauthConsentLoadError } from "./OauthConsentLoadError";
import { OauthConsentSkeleton } from "./OauthConsentSkeleton";
import { OauthConsentView } from "./OauthConsentView";
import { OauthRequestIncomplete } from "./OauthRequestIncomplete";

export function OauthConsent() {
  const request = readConsentRequest(useSearchParams());

  return request === null ? <OauthRequestIncomplete /> : <RequestedConsent request={request} />;
}

interface RequestedConsentProps {
  request: ConsentRequest;
}

function RequestedConsent({ request }: Readonly<RequestedConsentProps>) {
  const user = useSessionUser();
  const { refetch: refetchSession } = useSession();
  const assistant = useAssistant(request.clientId);
  const organization = useLandingOrganization();

  if (assistant.data === null) {
    return <OauthRequestIncomplete />;
  }

  if (user === null || assistant.isPending || organization.isPending) {
    return <OauthConsentSkeleton />;
  }

  if (assistant.data === undefined || organization.data === undefined) {
    const retry = () => {
      void refetchSession();
      void assistant.refetch();
      void organization.refetch();
    };

    return <OauthConsentLoadError onRetry={retry} />;
  }

  return (
    <OauthConsentView
      assistantName={assistant.data.name}
      email={user.email}
      hasActivePlan={organization.data !== null && organization.data.accessState !== "restricted"}
      request={request}
    />
  );
}
