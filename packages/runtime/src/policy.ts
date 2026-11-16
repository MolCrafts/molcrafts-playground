/**
 * What a kernel installs after Pyodide boots.
 *
 * The Pyodide build is fixed: jupyterlite-pyodide-kernel 0.8.6 is compiled
 * for 314.0.6. numpy, pyyaml, and rich come from that build's lock.
 * Science packages are micropip requirements. Leave a name unpinned to
 * take the latest release. Pin molvis in the MolVis plugin, because its
 * RPC catalog has to match the page.
 */

export const PYODIDE_VERSION = "314.0.6";

export const PYODIDE_INDEX_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

export interface BootstrapStage {
  readonly label: string;
  readonly source: string;
}

export interface KernelInstallPolicy {
  readonly pyodideIndexUrl: string;
  /** Packages loaded from the Pyodide lock, not from PyPI. */
  readonly pyodidePackages: readonly string[];
  /** micropip requirements. An unpinned name installs the latest release. */
  readonly micropipRequirements: readonly string[];
  /** Python executed after install. The standalone site passes none. */
  readonly bootstrap: readonly BootstrapStage[];
}

const PYODIDE_PACKAGES = ["micropip", "numpy", "pyyaml", "rich"] as const;

/** Latest molrs, molpy, and molvis. No Stage bootstrap. */
export function standalonePolicy(): KernelInstallPolicy {
  return {
    pyodideIndexUrl: PYODIDE_INDEX_URL,
    pyodidePackages: PYODIDE_PACKAGES,
    micropipRequirements: ["molcrafts-molrs", "molcrafts-molpy", "molcrafts-molvis"],
    bootstrap: [],
  };
}

/**
 * Same science packages as the site, with molvis pinned to the host page.
 * `bootstrap` is the RPC bridge and `Stage.from_inprocess` source.
 */
export function molvisPluginPolicy(
  molvisVersion: string,
  bootstrap: readonly BootstrapStage[] = [],
): KernelInstallPolicy {
  const version = molvisVersion.trim();
  if (!version || version.startsWith("=") || version.includes(" ")) {
    throw new Error(`molvis version must be a plain version, got ${molvisVersion}`);
  }
  return {
    pyodideIndexUrl: PYODIDE_INDEX_URL,
    pyodidePackages: PYODIDE_PACKAGES,
    micropipRequirements: [
      "molcrafts-molrs",
      "molcrafts-molpy",
      `molcrafts-molvis==${version}`,
    ],
    bootstrap,
  };
}
