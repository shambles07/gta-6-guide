# Release protocol

## Make a change

1. Create a branch from `main`.
2. Make the change, with tests.
3. Describe it for users with `changie new`. To install changie:

   ```bash
   go install github.com/miniscruff/changie@v1.27.0
   ```

4. Run `make lint test e2e`.
5. Open a pull request. CI must pass before merging. Use the `skip-changelog` label only for changes users will not
   notice, such as CI fixes.

## Choose the version

Versions follow Semantic Versioning, and changie picks the next one from the entry kinds:

| Kind | Bump |
|---|---|
| Removed | Major |
| Added, Changed | Minor |
| Fixed, Security, Data | Patch |

## Publish a release

1. On GitHub, go to **Actions**, then **Prepare release**, then **Run workflow**. It updates the changelog and opens
   a `Release vX.Y.Z` pull request.
2. Review the version and changelog.
3. Merge it. The **Release** workflow then tags the version and publishes:
   - Windows, macOS, and Linux executables with checksums, on the releases page
   - A Docker image for `amd64` and `arm64`, at `ghcr.io/shambles07/gta-6-guide`
4. Download one executable and check that it starts.

If publishing fails partway, fix the cause and run the **Release** workflow by hand from `main`. It reuses the tag.

## Fix a bad release

Do not move or reuse a tag. Fix the problem in a new pull request and publish a new patch version.

## One-time setup

In the repository settings, under **Actions**, then **General**, turn on
**Allow GitHub Actions to create and approve pull requests**.
