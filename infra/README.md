# The evening job

Each evening a job makes tomorrow's call and commits it to `ledger/calls.jsonl`. It trains the forecast again on everything known so far, so there is no saved model to go stale. It runs in two places until GitHub has proven itself ([why](../docs/decisions.md#running-it)). Whichever finishes first publishes, and the other stops.

| | When it runs | Its token |
|---|---|---|
| GitHub, [`evening.yml`](../.github/workflows/evening.yml) | At 18:20 Central, if a run is waiting by then. Otherwise when the next run starts, up to midnight | GitHub hands one to each run |
| Azure, [`main.bicep`](main.bicep), the backup | At 18:30 Central in winter and 19:30 in summer, then twice more, an hour apart | Made by hand, expires in March 2027 |

The [`watch`](../.github/workflows/watch.yml) workflow fails when a call is missing or when recent forecasts are off by more than 6% on average, and GitHub emails the owner.

## On GitHub

Each published call starts [`next-evening.yml`](../.github/workflows/next-evening.yml), which waits and then starts the next evening's run. The wait is a setting, not code: under Settings, Environments, `next-evening`, the wait timer has to be 1410 minutes, which is 23.5 hours. Without it the booked run starts at once, finds nothing to do and ends, and only the hourly timer is left.

After changing who gets the emails, or if they don't arrive, disable the `watch` workflow in the Actions tab and enable it again. GitHub emails scheduled failures to the person who last did that. Check that email is switched on for Actions under [notification settings](https://github.com/settings/notifications).

## On Azure

The image is only built while the repository is public.

1. Run the `image` workflow by hand from the Actions tab, then make the `peakpause` package public in its settings, so that Azure can pull it without a login.
2. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) for this repository only, with **Contents: read and write** and nothing else. It expires after the time you pick.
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

Run the deployment command again after changing `main.bicep` or replacing the token.

See its runs, or stop it:

```sh
az containerapp job execution list --name evening-call --resource-group peakpause --output table
az containerapp job delete --name evening-call --resource-group peakpause
```

**Don't delete the `peakpause` resource group to stop the job.** A free Azure account may hold only one Container Apps environment, so another site shares the one in this group and would go offline with it.
