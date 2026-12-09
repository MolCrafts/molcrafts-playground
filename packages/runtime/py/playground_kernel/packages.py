"""Package installation at kernel start.

Imports no IPython: the worker runs it before the kernel exists.
"""

import micropip
from packaging.requirements import Requirement
from packaging.utils import canonicalize_name

from .wire import dumps

__all__ = ["install", "mock_frontend_packages"]

#: ipywidgets depends on these, but they only carry the JupyterLab and
#: classic-notebook frontends. Mocked, so installing ipywidgets does not
#: download them. The versions satisfy ipywidgets 8's ``~=`` pins.
FRONTEND_PACKAGES = {"widgetsnbextension": "4.0.999", "jupyterlab-widgets": "3.0.999"}


def mock_frontend_packages() -> None:
    for name, version in FRONTEND_PACKAGES.items():
        micropip.add_mock_package(name, version)


async def install(requirement: str) -> str:
    """Install one requirement; return ``{name, version, source}`` as JSON.

    ``source`` is ``"pyodide"`` for packages built into the Pyodide
    distribution and ``"pypi"`` for everything else.
    """
    name = canonicalize_name(Requirement(requirement).name)
    await micropip.install(requirement)
    for package in micropip.list().values():
        if canonicalize_name(package.name) == name:
            source = "pyodide" if package.source == "pyodide" else "pypi"
            return dumps({"name": package.name, "version": package.version, "source": source})
    raise RuntimeError(f"{requirement} installed, but micropip does not list {name}")
