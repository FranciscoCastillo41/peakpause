# Running it on Azure

The job is moving to GitHub ([`evening.yml`](../.github/workflows/evening.yml), [why](../docs/decisions.md#running-it)). Until that has proven itself, both run, and whichever finishes first publishes the call.

A Container Apps job wakes up each evening, makes tomorrow's call and commits it to `ledger/calls.jsonl` on GitHub. It trains the forecast again on everything known so far, so there is no saved model to go stale. If a run fails, two later ones try again. Downloads are kept on a small file share.

The `watch` workflow runs on GitHub instead of Azure. It fails when a call is missing or when recent forecasts are off by more than 6% on average, and GitHub emails the owner.

## Set it up once

The image is only built while the repository is public.

1. Run the `image` workflow by hand from the Actions tab, then make the `peakpause` package public in its settings, so that Azure can pull it without a login.
2. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) for this repository only, with **Contents: read and write** and nothing else. It expires after the time you pick, and the `watch` email is the reminder.
3. Open [Azure Cloud Shell](https://shell.azure.com) (Bash) and run the commands below. The last one asks for the token without showing it.

```sh
git clone https://github.com/FranciscoCastillo41/peakpause && cd peakpause
az provider register --wait --namespace Microsoft.App
az provider register --wait --namespace Microsoft.OperationalInsights
az provider register --wait --namespace Microsoft.Storage
az group create --name peakpause --location southcentralus
az deployment group create --resource-group peakpause --template-file infra/main.bicep \
  --parameters repository=FranciscoCastillo41/peakpause
```

4. After the first call is published, open the `watch` workflow in the Actions tab, disable it and enable it again. GitHub emails scheduled failures to the person who last did that. Check that email is switched on for Actions under [notification settings](https://github.com/settings/notifications).

Run the deployment command again after changing `main.bicep` or replacing the token.

## Look at it, or take it down

```sh
az containerapp job execution list --name evening-call --resource-group peakpause --output table
az group delete --name peakpause   # removes everything Azure bills for; the log stays on GitHub
```
