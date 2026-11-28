Feature: Store architecture in a custom project directory
  Scenario: Initialize with a custom architecture directory
    Given a repository has no Groma project records
    When a developer runs groma init with --directory doc/architecture
    Then Groma stores the architecture in doc/architecture/
    And writes groma.config.json selecting doc/architecture
    And every later architecture command uses doc/architecture/

  Scenario: A later command discovers the configured directory
    Given a repository's groma.config.json selects support/groma
    And support/groma/ holds the Groma project records
    When a developer runs any Groma architecture command
    Then Groma reads and writes the architecture in support/groma/

  Scenario: The default directories still work without a root config
    Given a repository has no groma.config.json
    When its architecture lives in groma/ or .groma/
    Then Groma uses that directory

  Scenario: A conflicting directory is refused
    Given a repository already stores architecture in groma/
    When a developer runs groma init with a different --directory
    Then Groma reports the directory it already uses
