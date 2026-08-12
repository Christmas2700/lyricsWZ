#!/bin/bash
set -e

cd "$(dirname "$0")/.."

python3 -m venv .venv-sensevoice
source .venv-sensevoice/bin/activate

python -m pip install --upgrade pip || echo "pip upgrade skipped because of network/SSL issues."

if ! pip install -r requirements-sensevoice.txt; then
  echo "Default PyPI install failed, retrying with Tsinghua mirror..."
  pip install -i https://pypi.tuna.tsinghua.edu.cn/simple -r requirements-sensevoice.txt
fi

echo "SenseVoice test environment installed."
echo "安装完成后请先下载模型："
echo "source .venv-sensevoice/bin/activate"
echo "python scripts/download_sensevoice_hf.py"
echo
echo "然后测试："
echo "python scripts/test_sensevoice_file.py /private/tmp/sensevoice-test.aiff"
