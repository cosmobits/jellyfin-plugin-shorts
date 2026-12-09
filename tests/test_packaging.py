import importlib.util
import contextlib
import io
import json
import tempfile
import zipfile
from unittest.mock import patch
import pathlib
import unittest

path=pathlib.Path(__file__).resolve().parents[1]/'scripts/package_plugin.py'
spec=importlib.util.spec_from_file_location('package_plugin',path)
package=importlib.util.module_from_spec(spec)
spec.loader.exec_module(package)

class CatalogTests(unittest.TestCase):
    def test_merge_preserves_older_releases_and_is_idempotent(self):
        old=[{'guid':'plugin','name':'Shorts','versions':[{'version':'0.1.0.0','targetAbi':'12.2.0.0','checksum':'old'}]}]
        new=[{'guid':'plugin','name':'Shorts','versions':[{'version':'0.2.0.0','targetAbi':'12.2.0.0','checksum':'new'}]}]
        merged=package.merge_catalog(old,new)
        self.assertEqual([v['version'] for v in merged[0]['versions']],['0.2.0.0','0.1.0.0'])
        self.assertEqual(package.merge_catalog(merged,new),merged)

    def test_keeps_separate_abi_versions(self):
        old=[{'guid':'plugin','versions':[{'version':'1.0.0.0','targetAbi':'12.2.0.0'}]}]
        new=[{'guid':'plugin','versions':[{'version':'1.0.0.0','targetAbi':'12.3.0.0'}]}]
        self.assertEqual(len(package.merge_catalog(old,new)[0]['versions']),2)

class ArtworkPackagingTests(unittest.TestCase):
    def test_catalog_and_install_archive_resolve_the_same_icon(self):
        with tempfile.TemporaryDirectory() as directory:
            root=pathlib.Path(directory)
            project=root/'plugin/Jellyfin.Plugin.Shorts'
            assembly=project/'bin/Release/net10.0/Jellyfin.Plugin.Shorts.dll'
            assembly.parent.mkdir(parents=True)
            assembly.write_bytes(b'test assembly')
            (project/'Jellyfin.Plugin.Shorts.csproj').write_text('<Project><PropertyGroup><Version>0.1.6.0</Version></PropertyGroup></Project>')
            (root/'assets').mkdir()
            icon=(package.ROOT/'assets'/package.ICON_NAME).read_bytes()
            (root/'assets'/package.ICON_NAME).write_bytes(icon)
            (root/'LICENSE').write_text('test license')
            (root/'docs').mkdir()
            (root/'docs/INSTALL.md').write_text('test instructions')
            with patch.object(package,'ROOT',root), patch('sys.argv',['package_plugin.py','--expected-tag','v0.1.6']), contextlib.redirect_stdout(io.StringIO()):
                package.main()
            catalog=json.loads((root/'artifacts/release-manifest.json').read_text())[0]
            self.assertEqual(catalog['imageUrl'],package.ICON_URL)
            self.assertTrue(catalog['imageUrl'].endswith('/'+package.ICON_NAME))
            with zipfile.ZipFile(root/'artifacts/jellyfin-shorts-0.1.6.0.zip') as archive:
                metadata=json.loads(archive.read('meta.json'))
                self.assertEqual(metadata['guid'],catalog['guid'])
                self.assertEqual(metadata['version'],catalog['versions'][0]['version'])
                self.assertEqual(archive.read(metadata['imagePath']),icon)
                self.assertEqual(metadata['assemblies'],['Jellyfin.Plugin.Shorts.dll'])
                self.assertEqual(set(archive.namelist()),{'Jellyfin.Plugin.Shorts.dll','LICENSE','INSTALL.md',package.ICON_NAME,'meta.json'})

if __name__=='__main__':
    unittest.main()
