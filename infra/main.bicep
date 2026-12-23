@description('GitHub repository that holds the public call log, as owner/name.')
param repository string

@secure()
@description('Fine-grained GitHub token that can write contents in that repository only.')
param githubToken string

param location string = resourceGroup().location
param image string = 'ghcr.io/${toLower(repository)}:latest'

var dataShare = 'data'

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'peakpause${uniqueString(resourceGroup().id)}'
  location: location
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' }
  properties: {
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    allowBlobPublicAccess: false
  }

  resource files 'fileServices' = {
    name: 'default'

    resource share 'shares' = {
      name: dataShare
      properties: { shareQuota: 1 }
    }
  }
}

resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: 'peakpause-logs'
  location: location
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
    workspaceCapping: { dailyQuotaGb: 1 }
  }
}

resource environment 'Microsoft.App/managedEnvironments@2025-01-01' = {
  name: 'peakpause'
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logs.properties.customerId
        sharedKey: logs.listKeys().primarySharedKey
      }
    }
  }

  resource data 'storages' = {
    name: dataShare
    properties: {
      azureFile: {
        accountName: storage.name
        accountKey: storage.listKeys().keys[0].value
        shareName: storage::files::share.name
        accessMode: 'ReadWrite'
      }
    }
  }
}

resource evening 'Microsoft.App/jobs@2025-01-01' = {
  name: 'evening-call'
  location: location
  properties: {
    environmentId: environment.id
    configuration: {
      triggerType: 'Schedule'
      scheduleTriggerConfig: {
        // UTC. The first run is at 18:30 Central in winter and 19:30 in summer, always after the
        // 18:00 start. The later two do nothing unless an earlier one failed.
        cronExpression: '30 0-2 * * *'
      }
      replicaTimeout: 1800
      replicaRetryLimit: 0
      secrets: [
        { name: 'github-token', value: githubToken }
      ]
    }
    template: {
      containers: [
        {
          name: 'peakcall'
          image: image
          args: ['--data', '/state/data', '--ledger', '/tmp/calls.jsonl', 'evening']
          env: [
            { name: 'GITHUB_REPOSITORY', value: repository }
            { name: 'GITHUB_TOKEN', secretRef: 'github-token' }
          ]
          resources: { cpu: json('2.0'), memory: '4Gi' }
          volumeMounts: [
            { volumeName: 'state', mountPath: '/state' }
          ]
        }
      ]
      volumes: [
        {
          name: 'state'
          storageType: 'AzureFile'
          storageName: environment::data.name
          mountOptions: 'uid=1000,gid=1000'
        }
      ]
    }
  }
}
